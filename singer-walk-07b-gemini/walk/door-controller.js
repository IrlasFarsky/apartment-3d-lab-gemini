// SINGER-WALK-06A: Runtime extraction & smooth animation for main entrance door 1-O055
import * as T from 'three';

export const MAIN_DOOR_SPEC = Object.freeze({
  id: '1-O055',
  label: 'Главная дверь',
  // Extraction bounds in Three.js world space (X, Y_up, Z_plan)
  box: { xMin: 21.55, xMax: 21.95, zMin: 8.55, zMax: 9.96, yMax: 2.07 },
  hinge: [21.738, 0.0, 8.6233],
  center: [21.738, 1.03, 9.2583],
  width: 1.27,
  height: 2.06,
  halfThick: 0.036,
  openAngle: -Math.PI / 2, // Swings inward (-X) into vestibule
  animSpeed: 2.4,          // rad/s (~0.65 s for 90 deg)
  interactDist: 1.80,
});

export class DoorController {
  constructor(levels) {
    this.spec = MAIN_DOOR_SPEC;
    this.pivot = new T.Group();
    this.pivot.position.set(...this.spec.hinge);
    this.angle = 0;
    this.targetAngle = 0;
    this.extractedTris = 0;
    this.inRange = false;

    if (levels && levels[0]) {
      this._extractLeaf(levels[0]);
      levels[0].add(this.pivot);
    }
  }

  _extractLeaf(level0) {
    const b = this.spec.box;
    const [hx, hy, hz] = this.spec.hinge;

    for (const mesh of [...level0.children]) {
      if (!mesh.isMesh || mesh.userData?.cap || mesh.userData?.part !== 'leaf') continue;
      const pos = mesh.geometry.attributes.position;
      const nrm = mesh.geometry.attributes.normal;
      if (!pos) continue;

      const keepPos = [], keepNrm = [];
      const doorPos = [], doorNrm = [];

      for (let i = 0; i < pos.count; i += 3) {
        const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
        const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
        const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
        const isDoor = cx > b.xMin && cx < b.xMax && cz > b.zMin && cz < b.zMax && cy < b.yMax;
        const dstP = isDoor ? doorPos : keepPos;
        const dstN = isDoor ? doorNrm : keepNrm;
        for (let k = 0; k < 3; k++) {
          const j = i + k;
          dstP.push(
            isDoor ? pos.getX(j) - hx : pos.getX(j),
            isDoor ? pos.getY(j) - hy : pos.getY(j),
            isDoor ? pos.getZ(j) - hz : pos.getZ(j)
          );
          if (nrm) dstN.push(nrm.getX(j), nrm.getY(j), nrm.getZ(j));
        }
        if (isDoor) this.extractedTris++;
      }

      if (doorPos.length > 0) {
        // Update original static mesh with remaining triangles (zero duplication)
        const newStaticGeo = new T.BufferGeometry();
        newStaticGeo.setAttribute('position', new T.Float32BufferAttribute(keepPos, 3));
        if (keepNrm.length) newStaticGeo.setAttribute('normal', new T.Float32BufferAttribute(keepNrm, 3));
        else newStaticGeo.computeVertexNormals();
        mesh.geometry.dispose();
        mesh.geometry = newStaticGeo;

        // Create animated leaf mesh with exact original material
        const doorGeo = new T.BufferGeometry();
        doorGeo.setAttribute('position', new T.Float32BufferAttribute(doorPos, 3));
        if (doorNrm.length) doorGeo.setAttribute('normal', new T.Float32BufferAttribute(doorNrm, 3));
        else doorGeo.computeVertexNormals();
        const doorMesh = new T.Mesh(doorGeo, mesh.material);
        doorMesh.castShadow = mesh.castShadow;
        doorMesh.receiveShadow = mesh.receiveShadow;
        doorMesh.userData = { ...mesh.userData, dynamicDoor: this.spec.id };
        this.pivot.add(doorMesh);
      }
    }
  }

  get isOpen() {
    return Math.abs(this.targetAngle) > 0.01;
  }

  getSegment(angle = this.angle) {
    const [hx, , hz] = this.spec.hinge;
    const w = this.spec.width;
    return {
      ax: hx,
      az: hz,
      bx: hx + w * Math.sin(angle),
      bz: hz + w * Math.cos(angle),
      halfThick: this.spec.halfThick,
      yMin: 0.0,
      yMax: this.spec.height,
    };
  }

  isPlayerInRange(px, pz, feetY) {
    if (feetY > 1.5 || feetY < -1.5) return false;
    const [cx, , cz] = this.spec.center;
    return Math.hypot(px - cx, pz - cz) <= this.spec.interactDist;
  }

  toggle() {
    this.targetAngle = this.isOpen ? 0 : this.spec.openAngle;
    return this.isOpen;
  }

  // Distance squared from point (px, pz) to door leaf segment at given angle
  _distToLeaf(px, pz, angle) {
    const seg = this.getSegment(angle);
    const abx = seg.bx - seg.ax, abz = seg.bz - seg.az;
    const lenSq = abx * abx + abz * abz;
    let t = lenSq > 1e-12 ? ((px - seg.ax) * abx + (pz - seg.az) * abz) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));
    const qx = seg.ax + abx * t, qz = seg.az + abz * t;
    return Math.hypot(px - qx, pz - qz);
  }

  update(dt, px, pz, feetY, playerRadius) {
    this.inRange = this.isPlayerInRange(px, pz, feetY);
    const diff = this.targetAngle - this.angle;
    if (Math.abs(diff) < 1e-4) {
      this.angle = this.targetAngle;
      this.pivot.rotation.y = this.angle;
      return;
    }
    const step = Math.sign(diff) * Math.min(Math.abs(diff), this.spec.animSpeed * dt);
    const nextAngle = this.angle + step;

    // Anti-crush: prevent door leaf from swinging into the player cylinder
    if (feetY < this.spec.height && feetY + 1.85 > 0.0) {
      const minClear = playerRadius + this.spec.halfThick + 0.02;
      if (this._distToLeaf(px, pz, nextAngle) < minClear) {
        return; // Pause animation until player clears the swing arc
      }
    }

    this.angle = nextAngle;
    this.pivot.rotation.y = this.angle;
  }
}
