// SINGER-WALK-04A: Horizontal cylinder-vs-wall collision system with 2D spatial hash grid
import * as T from 'three';

export const PLAYER_COLLISION = Object.freeze({
  radius: 0.30,
  height: 1.85,
  eyeHeight: 1.70,
  footMargin: 0.08,
  ceilingMinY: 0.35, // Overhead/sloped surfaces below feet+0.35 are floor, not ceiling
  cellSize: 1.0,
  maxSubstep: 0.075,
  iterations: 4,
});

// 2D point-in-convex-polygon test in XZ (works for clipped triangles, 3..5 verts)
function pointInPoly2D(px, pz, buf, n) {
  if (n < 3) return false;
  let pos = 0, neg = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x0 = buf[i * 2], z0 = buf[i * 2 + 1];
    const x1 = buf[j * 2], z1 = buf[j * 2 + 1];
    const cross = (x1 - x0) * (pz - z0) - (z1 - z0) * (px - x0);
    if (cross > 1e-9) pos++;
    else if (cross < -1e-9) neg++;
    if (pos > 0 && neg > 0) return false;
  }
  return true;
}

// Closest point on 2D segment (ax,az)-(bx,bz) to (px,pz)
function closestOnSeg2D(px, pz, ax, az, bx, bz, out) {
  const abx = bx - ax, abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  let t = 0;
  if (lenSq > 1e-12) {
    t = ((px - ax) * abx + (pz - az) * abz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  out[0] = ax + abx * t;
  out[1] = az + abz * t;
  const dx = px - out[0], dz = pz - out[1];
  return dx * dx + dz * dz;
}

// Clip a 3D triangle against vertical band [yLo, yHi] and return XZ polygon vertices (flat array)
function clipTriY(ax, ay, az, bx, by, bz, cx, cy, cz, yLo, yHi, buf) {
  // Start with 3 vertices in [x, y, z]
  let n = 3;
  let src = [ax, ay, az, bx, by, bz, cx, cy, cz];
  const clipPlane = (pts, count, yCut, keepAbove) => {
    const dst = [];
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const x0 = pts[i * 3], y0 = pts[i * 3 + 1], z0 = pts[i * 3 + 2];
      const x1 = pts[j * 3], y1 = pts[j * 3 + 1], z1 = pts[j * 3 + 2];
      const in0 = keepAbove ? y0 >= yCut : y0 <= yCut;
      const in1 = keepAbove ? y1 >= yCut : y1 <= yCut;
      if (in0) dst.push(x0, y0, z0);
      if (in0 !== in1) {
        const dy = y1 - y0;
        const t = Math.abs(dy) > 1e-12 ? (yCut - y0) / dy : 0;
        dst.push(x0 + (x1 - x0) * t, yCut, z0 + (z1 - z0) * t);
      }
    }
    return dst;
  };
  src = clipPlane(src, n, yLo, true);
  n = src.length / 3;
  if (n < 2) return 0;
  src = clipPlane(src, n, yHi, false);
  n = src.length / 3;
  if (n < 2) return 0;
  for (let i = 0; i < n; i++) {
    buf[i * 2] = src[i * 3];
    buf[i * 2 + 1] = src[i * 3 + 2];
  }
  return n;
}

export class HorizontalCollider {
  constructor(cellSize = PLAYER_COLLISION.cellSize) {
    this.cellSize = cellSize;
    this.tris = []; // { ax,ay,az, bx,by,bz, cx,cy,cz, yMin, yMax }
    this.grid = new Map();
    this._visitStamp = 0;
    this._visited = new Int32Array(0);
    this._polyBuf = new Float64Array(16);
    this._tmpPt = [0, 0];
    this.dynamicDoors = [];
  }

  addDynamicDoor(door) {
    if (door && !this.dynamicDoors.includes(door)) this.dynamicDoors.push(door);
  }

  _cellKey(ix, iz) {
    return (ix + 10000) * 20001 + (iz + 10000);
  }

  addMesh(mesh, isOverhead = false) {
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
      // For wall meshes, skip flat floors/ceilings; for overhead/roof meshes, keep all slopes & ceilings
      if (!isOverhead && Math.abs(nrm.y / area2) >= 0.72) continue;

      const yMin = Math.min(a.y, b.y, c.y);
      const yMax = Math.max(a.y, b.y, c.y);
      const xMin = Math.min(a.x, b.x, c.x);
      const xMax = Math.max(a.x, b.x, c.x);
      const zMin = Math.min(a.z, b.z, c.z);
      const zMax = Math.max(a.z, b.z, c.z);

      const idx = this.tris.length;
      this.tris.push({
        ax: a.x, ay: a.y, az: a.z,
        bx: b.x, by: b.y, bz: b.z,
        cx: c.x, cy: c.y, cz: c.z,
        yMin, yMax, isOverhead,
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

  buildFromScene({ levels = [], parts = {}, sur = null }) {
    this.tris.length = 0;
    this.grid.clear();
    const solidParts = new Set(['wall', 'inner', 'stack', 'leaf']);
    let meshCount = 0, overheadTris = 0;

    for (const grp of levels) {
      if (!grp) continue;
      grp.updateWorldMatrix(true, true);
      for (const obj of grp.children) {
        if (!obj.isMesh || obj.userData?.cap) continue;
        if (solidParts.has(obj.userData?.part)) {
          if (this.addMesh(obj, false) > 0) meshCount++;
        } else if (obj.userData?.part === 'deck') {
          // Upper-floor slabs act as ceilings for the level below
          const added = this.addMesh(obj, true);
          if (added > 0) { meshCount++; overheadTris += added; }
        }
      }
    }

    // Attic walls & chimney shafts
    for (const key of ['gable', 'shafts']) {
      const grp = parts[key];
      if (!grp) continue;
      grp.updateWorldMatrix(true, true);
      for (const obj of grp.children) {
        if (!obj.isMesh || obj.isInstancedMesh) continue;
        if (this.addMesh(obj, false) > 0) meshCount++;
      }
    }

    // Attic slab (ceiling of L2, with stair opening)
    if (parts.slab) {
      parts.slab.updateWorldMatrix(true, true);
      for (const obj of parts.slab.children) {
        if (!obj.isMesh || obj.isInstancedMesh) continue;
        const added = this.addMesh(obj, true);
        if (added > 0) { meshCount++; overheadTris += added; }
      }
    }

    // Real roof slopes & soffits (sur)
    if (sur) {
      sur.updateWorldMatrix(true, true);
      for (const obj of sur.children) {
        if (!obj.isMesh || obj.isInstancedMesh) continue;
        const added = this.addMesh(obj, true);
        if (added > 0) { meshCount++; overheadTris += added; }
      }
    }

    this._visited = new Int32Array(this.tris.length);
    return { meshCount, triCount: this.tris.length, overheadTris, cellCount: this.grid.size };
  }

  // Test if cylinder at (px, pz) with feetY penetrates any obstacle (walls + overhead ceilings/roofs)
  checkOverlap(px, pz, feetY, radius = PLAYER_COLLISION.radius, overheadOnly = false) {
    const yHi = feetY + PLAYER_COLLISION.height;
    const rSq = radius * radius;
    const ix0 = Math.floor((px - radius) / this.cellSize);
    const ix1 = Math.floor((px + radius) / this.cellSize);
    const iz0 = Math.floor((pz - radius) / this.cellSize);
    const iz1 = Math.floor((pz + radius) / this.cellSize);
    const stamp = ++this._visitStamp;
    let maxPen = 0;

    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const list = this.grid.get(this._cellKey(ix, iz));
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const idx = list[k];
          if (this._visited[idx] === stamp) continue;
          this._visited[idx] = stamp;
          const t = this.tris[idx];
          if (overheadOnly && !t.isOverhead) continue;
          const yLo = feetY + (t.isOverhead ? PLAYER_COLLISION.ceilingMinY : PLAYER_COLLISION.footMargin);
          if (t.yMax <= yLo || t.yMin >= yHi) continue;
          const n = clipTriY(t.ax, t.ay, t.az, t.bx, t.by, t.bz, t.cx, t.cy, t.cz, yLo, yHi, this._polyBuf);
          if (n < 2) continue;
          if (t.isOverhead && n >= 3 && pointInPoly2D(px, pz, this._polyBuf, n)) {
            if (radius > maxPen) maxPen = radius;
            continue;
          }
          let bestSq = Infinity;
          for (let e = 0; e < n; e++) {
            const e2 = (e + 1) % n;
            const dSq = closestOnSeg2D(
              px, pz,
              this._polyBuf[e * 2], this._polyBuf[e * 2 + 1],
              this._polyBuf[e2 * 2], this._polyBuf[e2 * 2 + 1],
              this._tmpPt
            );
            if (dSq < bestSq) bestSq = dSq;
          }
          if (bestSq < rSq) {
            const pen = radius - Math.sqrt(bestSq);
            if (pen > maxPen) maxPen = pen;
          }
        }
      }
    }
    if (!overheadOnly) {
      for (let d = 0; d < this.dynamicDoors.length; d++) {
        const seg = this.dynamicDoors[d].getSegment();
        if (seg.yMax <= feetY + PLAYER_COLLISION.footMargin || seg.yMin >= yHi) continue;
        const dSq = closestOnSeg2D(px, pz, seg.ax, seg.az, seg.bx, seg.bz, this._tmpPt);
        const effR = radius + seg.halfThick;
        if (dSq < effR * effR) {
          const pen = effR - Math.sqrt(dSq);
          if (pen > maxPen) maxPen = pen;
        }
      }
    }
    return maxPen;
  }

  checkHeadroom(px, pz, feetY, radius = PLAYER_COLLISION.radius) {
    return this.checkOverlap(px, pz, feetY, radius, true) === 0;
  }

  // Move horizontally from (x, z) by (dx, dz) with anti-tunneling substeps, wall sliding & ceiling/roof clearance
  moveHorizontal(x, z, dx, dz, feetY, radius = PLAYER_COLLISION.radius) {
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-9) return { x, z, collided: false };

    const steps = Math.max(1, Math.ceil(dist / PLAYER_COLLISION.maxSubstep));
    const sx = dx / steps, sz = dz / steps;
    const yHi = feetY + PLAYER_COLLISION.height;
    const rSq = radius * radius;
    let cx = x, cz = z, collided = false;

    for (let s = 0; s < steps; s++) {
      cx += sx;
      cz += sz;

      for (let it = 0; it < PLAYER_COLLISION.iterations; it++) {
        const ix0 = Math.floor((cx - radius) / this.cellSize);
        const ix1 = Math.floor((cx + radius) / this.cellSize);
        const iz0 = Math.floor((cz - radius) / this.cellSize);
        const iz1 = Math.floor((cz + radius) / this.cellSize);
        const stamp = ++this._visitStamp;
        let pushed = false;

        for (let ix = ix0; ix <= ix1; ix++) {
          for (let iz = iz0; iz <= iz1; iz++) {
            const list = this.grid.get(this._cellKey(ix, iz));
            if (!list) continue;
            for (let k = 0; k < list.length; k++) {
              const idx = list[k];
              if (this._visited[idx] === stamp) continue;
              this._visited[idx] = stamp;
              const t = this.tris[idx];
              const yLo = feetY + (t.isOverhead ? PLAYER_COLLISION.ceilingMinY : PLAYER_COLLISION.footMargin);
              if (t.yMax <= yLo || t.yMin >= yHi) continue;

              const n = clipTriY(t.ax, t.ay, t.az, t.bx, t.by, t.bz, t.cx, t.cy, t.cz, yLo, yHi, this._polyBuf);
              if (n < 2) continue;

              let bestSq = Infinity, bx = 0, bz = 0;
              for (let e = 0; e < n; e++) {
                const e2 = (e + 1) % n;
                const dSq = closestOnSeg2D(
                  cx, cz,
                  this._polyBuf[e * 2], this._polyBuf[e * 2 + 1],
                  this._polyBuf[e2 * 2], this._polyBuf[e2 * 2 + 1],
                  this._tmpPt
                );
                if (dSq < bestSq) {
                  bestSq = dSq;
                  bx = this._tmpPt[0];
                  bz = this._tmpPt[1];
                }
              }

              const insideOverhead = t.isOverhead && n >= 3 && pointInPoly2D(cx, cz, this._polyBuf, n);
              if (bestSq < rSq || insideOverhead) {
                const d = Math.sqrt(bestSq);
                let nx, nz, pen;
                if (insideOverhead) {
                  // Push back toward nearest outside edge
                  if (d > 1e-6) {
                    nx = (bx - cx) / d;
                    nz = (bz - cz) / d;
                  } else {
                    const mLen = Math.hypot(sx, sz) || 1;
                    nx = -sx / mLen;
                    nz = -sz / mLen;
                  }
                  pen = radius + d + 1e-4;
                } else if (d > 1e-6) {
                  nx = (cx - bx) / d;
                  nz = (cz - bz) / d;
                  pen = radius - d + 1e-4;
                } else {
                  const mLen = Math.hypot(sx, sz) || 1;
                  nx = -sx / mLen;
                  nz = -sz / mLen;
                  pen = radius + 1e-4;
                }
                cx += nx * pen;
                cz += nz * pen;
                collided = true;
                pushed = true;
              }
            }
          }
        }
        // Resolve dynamic doors in each iteration
        for (let d = 0; d < this.dynamicDoors.length; d++) {
          const seg = this.dynamicDoors[d].getSegment();
          if (seg.yMax <= feetY + PLAYER_COLLISION.footMargin || seg.yMin >= yHi) continue;
          const dSq = closestOnSeg2D(cx, cz, seg.ax, seg.az, seg.bx, seg.bz, this._tmpPt);
          const effR = radius + seg.halfThick;
          if (dSq < effR * effR) {
            const distD = Math.sqrt(dSq);
            let nx, nz;
            if (distD > 1e-6) {
              nx = (cx - this._tmpPt[0]) / distD;
              nz = (cz - this._tmpPt[1]) / distD;
            } else {
              const mLen = Math.hypot(sx, sz) || 1;
              nx = -sx / mLen;
              nz = -sz / mLen;
            }
            const pen = effR - distD + 1e-4;
            cx += nx * pen;
            cz += nz * pen;
            collided = true;
            pushed = true;
          }
        }
        if (!pushed) break;
      }
    }
    return { x: cx, z: cz, collided };
  }
}
