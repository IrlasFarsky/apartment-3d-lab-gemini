// SINGER-WALK-04B: Vertical gravity, floor support & anti-tunneling grounding
import * as T from 'three';

export const GROUND_CONFIG = Object.freeze({
  gravity: 9.81,
  maxFallSpeed: 25.0,
  maxStepUp: 0.32,       // Max automatic stair step-up height (WALK-05A)
  maxStepDown: 0.36,     // Smooth step-down snap while grounded (prevents stair bounce)
  groundStick: 0.05,     // Keeps feet snapped on micro-variations while grounded
  minSafeY: -5.0,        // Recovery threshold below exterior ground (-1.26 m)
  cellSize: 1.0,
  sampleRatio: 0.72,     // Perimeter sample ring at 0.72 * playerRadius
});

// Exact 2D barycentric test in XZ plane; returns interpolated Y or null if outside
function sampleTriY(px, pz, t) {
  const v0x = t.cx - t.ax, v0z = t.cz - t.az;
  const v1x = t.bx - t.ax, v1z = t.bz - t.az;
  const v2x = px - t.ax,   v2z = pz - t.az;

  const d00 = v0x * v0x + v0z * v0z;
  const d01 = v0x * v1x + v0z * v1z;
  const d11 = v1x * v1x + v1z * v1z;
  const d20 = v2x * v0x + v2z * v0z;
  const d21 = v2x * v1x + v2z * v1z;

  const denom = d00 * d11 - d01 * d01;
  if (Math.abs(denom) < 1e-12) return null;
  const inv = 1 / denom;
  const u = (d11 * d20 - d01 * d21) * inv;
  const v = (d00 * d21 - d01 * d20) * inv;
  const eps = -1e-5;
  if (u >= eps && v >= eps && u + v <= 1 - eps) {
    return t.ay + u * (t.cy - t.ay) + v * (t.by - t.ay);
  }
  return null;
}

export class GroundSystem {
  constructor(cellSize = GROUND_CONFIG.cellSize) {
    this.cellSize = cellSize;
    this.tris = [];
    this.grid = new Map();
    this._visitStamp = 0;
    this._visited = new Int32Array(0);
    this._groundPlaneY = null; // Fast path for huge exterior ground mesh
  }

  _cellKey(ix, iz) {
    return (ix + 10000) * 20001 + (iz + 10000);
  }

  addMesh(mesh) {
    if (!mesh || !mesh.isMesh || !mesh.geometry) return 0;
    mesh.updateWorldMatrix(true, false);
    const mat = mesh.matrixWorld;
    const pos = mesh.geometry.attributes.position;
    if (!pos) return 0;
    const index = mesh.geometry.index;
    const count = index ? index.count : pos.count;

    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
    const ab = new T.Vector3(), ac = new T.Vector3(), nrm = new T.Vector3();
    let added = 0;

    for (let i = 0; i < count; i += 3) {
      const i0 = index ? index.getX(i) : i;
      const i1 = index ? index.getX(i + 1) : i + 1;
      const i2 = index ? index.getX(i + 2) : i + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(mat);
      b.fromBufferAttribute(pos, i1).applyMatrix4(mat);
      c.fromBufferAttribute(pos, i2).applyMatrix4(mat);

      ab.subVectors(b, a);
      ac.subVectors(c, a);
      nrm.crossVectors(ab, ac);
      const area2 = nrm.length();
      if (area2 < 1e-6) continue;
      // Keep horizontal / near-horizontal walkable surfaces only
      if (Math.abs(nrm.y / area2) < 0.72) continue;

      const xMin = Math.min(a.x, b.x, c.x);
      const xMax = Math.max(a.x, b.x, c.x);
      const zMin = Math.min(a.z, b.z, c.z);
      const zMax = Math.max(a.z, b.z, c.z);
      const yMin = Math.min(a.y, b.y, c.y);
      const yMax = Math.max(a.y, b.y, c.y);

      const idx = this.tris.length;
      this.tris.push({
        ax: a.x, ay: a.y, az: a.z,
        bx: b.x, by: b.y, bz: b.z,
        cx: c.x, cy: c.y, cz: c.z,
        xMin, xMax, zMin, zMax, yMin, yMax,
      });

      const ix0 = Math.floor(xMin / this.cellSize);
      const ix1 = Math.floor(xMax / this.cellSize);
      const iz0 = Math.floor(zMin / this.cellSize);
      const iz1 = Math.floor(zMax / this.cellSize);
      for (let ix = ix0; ix <= ix1; ix++) {
        for (let iz = iz0; iz <= iz1; iz++) {
          const key = this._cellKey(ix, iz);
          let list = this.grid.get(key);
          if (!list) { list = []; this.grid.set(key, list); }
          list.push(idx);
        }
      }
      added++;
    }
    return added;
  }

  buildFromScene({ levels = [], parts = {}, ground = null }) {
    this.tris.length = 0;
    this.grid.clear();
    this._groundPlaneY = null;
    const floorParts = new Set(['deck', 'outside', 'stair']);
    let meshCount = 0;

    for (const grp of levels) {
      if (!grp) continue;
      grp.updateWorldMatrix(true, true);
      for (const obj of grp.children) {
        if (!obj.isMesh || obj.userData?.cap) continue;
        if (!floorParts.has(obj.userData?.part)) continue;
        if (this.addMesh(obj) > 0) meshCount++;
      }
    }

    // Attic slab (floor + ceiling)
    if (parts.slab) {
      parts.slab.updateWorldMatrix(true, true);
      for (const obj of parts.slab.children) {
        if (!obj.isMesh || obj.isInstancedMesh) continue;
        if (this.addMesh(obj) > 0) meshCount++;
      }
    }

    // Exterior ground plane (stored analytically to avoid inserting a 200x200m quad into 40,000 grid cells)
    if (ground && ground.isMesh) {
      ground.updateWorldMatrix(true, false);
      this._groundPlaneY = ground.position.y;
      this._groundBounds = { xMin: -100, xMax: 100, zMin: -100, zMax: 100 };
      meshCount++;
    }

    this._visited = new Int32Array(this.tris.length);
    return { meshCount, triCount: this.tris.length, cellCount: this.grid.size, groundPlaneY: this._groundPlaneY };
  }

  // Find highest walkable surface within [yBottom, yTop] under cylinder (x, z, radius)
  findSupportY(x, z, yTop, yBottom, radius = 0.30) {
    const r = radius * GROUND_CONFIG.sampleRatio;
    const samples = [
      [x, z],
      [x + r, z],
      [x - r, z],
      [x, z + r],
      [x, z - r],
    ];

    let bestY = -Infinity;
    const ix0 = Math.floor((x - radius) / this.cellSize);
    const ix1 = Math.floor((x + radius) / this.cellSize);
    const iz0 = Math.floor((z - radius) / this.cellSize);
    const iz1 = Math.floor((z + radius) / this.cellSize);
    const stamp = ++this._visitStamp;

    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const list = this.grid.get(this._cellKey(ix, iz));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const idx = list[k];
          if (this._visited[idx] === stamp) continue;
          this._visited[idx] = stamp;
          const t = this.tris[idx];
          if (t.yMax < yBottom || t.yMin > yTop) continue;
          if (t.xMax < x - radius || t.xMin > x + radius || t.zMax < z - radius || t.zMin > z + radius) continue;

          for (let s = 0; s < samples.length; s++) {
            const y = sampleTriY(samples[s][0], samples[s][1], t);
            if (y !== null && y <= yTop && y >= yBottom && y > bestY) {
              bestY = y;
            }
          }
        }
      }
    }

    if (this._groundPlaneY !== null) {
      const gy = this._groundPlaneY;
      const b = this._groundBounds;
      if (gy <= yTop && gy >= yBottom && gy > bestY && x >= b.xMin && x <= b.xMax && z >= b.zMin && z <= b.zMax) {
        bestY = gy;
      }
    }

    return bestY > -Infinity ? bestY : null;
  }

  // Swept vertical integration with gravity, anti-tunneling landing, and stair step-up/step-down
  stepVertical(x, z, feetY, vy, grounded, dt, radius = 0.30, collider = null) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(feetY) || !Number.isFinite(vy)) {
      return { feetY, vy: 0, grounded: false, outOfBounds: true };
    }

    // 1. When grounded, check for step-up within [feetY + 0.005, feetY + maxStepUp]
    //    Only allow step-up if the full player collider has clearance at the new height.
    if (grounded) {
      const stepUpY = this.findSupportY(x, z, feetY + GROUND_CONFIG.maxStepUp, feetY + 0.005, radius);
      if (stepUpY !== null && stepUpY > feetY + 0.005) {
        if (!collider || collider.checkOverlap(x, z, stepUpY, radius) === 0) {
          return { feetY: stepUpY, vy: 0, grounded: true, outOfBounds: false };
        }
      }

      // 2. When grounded, check for level floor or smooth step-down within [feetY - maxStepDown, feetY + 0.005]
      const downY = this.findSupportY(x, z, feetY + 0.005, feetY - GROUND_CONFIG.maxStepDown, radius);
      if (downY !== null) {
        return { feetY: downY, vy: 0, grounded: true, outOfBounds: false };
      }
    }

    // 3. Airborne gravity & swept anti-tunneling landing
    const nextVy = Math.max(vy - GROUND_CONFIG.gravity * dt, -GROUND_CONFIG.maxFallSpeed);
    const nextY = feetY + nextVy * dt;

    const yTop = feetY + 0.08;
    const yBottom = Math.min(feetY, nextY) - 0.02;
    const hitY = this.findSupportY(x, z, yTop, yBottom, radius);

    if (hitY !== null && nextY <= hitY + 0.015) {
      return { feetY: hitY, vy: 0, grounded: true, outOfBounds: false };
    }

    const outOfBounds = nextY < GROUND_CONFIG.minSafeY;
    return { feetY: nextY, vy: nextVy, grounded: false, outOfBounds };
  }
}
