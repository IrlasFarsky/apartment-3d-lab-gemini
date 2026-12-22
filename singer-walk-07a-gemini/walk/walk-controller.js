// SINGER-WALK-02: Independent first-person camera controller (experimental, no collisions yet)
import * as T from 'three';
import { DesktopInput } from './input-desktop.js';
import { TouchInput } from './input-touch.js';
import { HorizontalCollider, PLAYER_COLLISION } from './collision.js';
import { GroundSystem } from './grounding.js';
import { DoorController } from './door-controller.js';

export const WALK_CONFIG = Object.freeze({
  eyeHeight: 1.70,
  fov: 72,
  near: 0.05,
  far: 250,
  walkSpeed: 1.5,
  sprintSpeed: 3.0,
  maxDt: 0.05,
  maxPitch: T.MathUtils.degToRad(82),
});

// Verified safe spawns in Three.js world coordinates (X, Y_up, Z_plan):
// - outside: South-West approach facing main entrance 1-O055 (ground Y = -1.26 m -> eye Y = 0.44 m)
// - hall: Grand Hall inside main entrance 1-O055 (L1 floor Y = 0.00 m -> eye Y = 1.70 m)
export const WALK_SPAWNS = Object.freeze({
  outside: {
    id: 'outside',
    label: 'Снаружи особняка',
    floorY: -1.26,
    position: [26.80, -1.26 + WALK_CONFIG.eyeHeight, 12.20],
    lookAt: [21.844, 1.90, 9.2583],
  },
  hall: {
    id: 'hall',
    label: 'Парадный холл (1 эт.)',
    floorY: 0.0,
    position: [18.20, 0.0 + WALK_CONFIG.eyeHeight, 9.26],
    lookAt: [12.00, 1.70, 9.26],
  },
});

export class WalkController {
  constructor({ canvas, onRender, onEnter, onExit, onStateChange, collisionSources }) {
    this.canvas = canvas;
    this.onRender = onRender;
    this.onEnter = onEnter || (() => {});
    this.onExit = onExit || (() => {});
    this.onStateChange = onStateChange || (() => {});

    // Extract interactive main entrance door BEFORE building static collider (zero duplication)
    this.door = collisionSources?.levels ? new DoorController(collisionSources.levels) : null;

    this.collider = new HorizontalCollider();
    this.collisionStats = collisionSources
      ? this.collider.buildFromScene(collisionSources)
      : { meshCount: 0, triCount: 0, cellCount: 0 };
    if (this.door) this.collider.addDynamicDoor(this.door);
    this.grounding = new GroundSystem();
    this.groundStats = collisionSources
      ? this.grounding.buildFromScene(collisionSources)
      : { meshCount: 0, triCount: 0, cellCount: 0, groundPlaneY: null };
    this.lastCollided = false;
    this.feetY = WALK_SPAWNS.outside.floorY;
    this.visualEyeY = WALK_SPAWNS.outside.floorY + WALK_CONFIG.eyeHeight;
    this.vy = 0;
    this.grounded = true;
    this.lastSafePos = { x: WALK_SPAWNS.outside.position[0], feetY: WALK_SPAWNS.outside.floorY, z: WALK_SPAWNS.outside.position[2] };
    this.recoveries = 0;

    this.camera = new T.PerspectiveCamera(
      WALK_CONFIG.fov,
      1,
      WALK_CONFIG.near,
      WALK_CONFIG.far
    );
    this.camera.rotation.order = 'YXZ';

    this.active = false;
    this.spawnId = 'outside';
    this.fixedEyeY = WALK_SPAWNS.outside.position[1];
    this.yaw = 0;
    this.pitch = 0;
    this.pointerLocked = false;

    this._rafId = null;
    this._lastTime = 0;
    this._loopCount = 0;
    this._forwardVec = new T.Vector3();
    this._rightVec = new T.Vector3();
    this._moveVec = new T.Vector3();

    this.input = new DesktopInput(
      canvas,
      (dx, dy) => this.look(dx, dy),
      (locked) => {
        this.pointerLocked = locked;
        this.onStateChange(this.getState());
      }
    );
    this.touch = new TouchInput(canvas.parentElement);

    this._onInteractKey = (e) => {
      if (!this.active || e.repeat || e.code !== 'KeyE') return;
      this.interact();
    };

    this._tick = (now) => {
      if (!this.active) {
        this._rafId = null;
        return;
      }
      const rawDt = this._lastTime ? (now - this._lastTime) / 1000 : 0;
      this._lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0), WALK_CONFIG.maxDt);
      this.step(dt);
      this.onRender(this.camera);
      this._rafId = requestAnimationFrame(this._tick);
    };
  }

  getState() {
    return {
      active: this.active,
      spawnId: this.spawnId,
      spawnLabel: WALK_SPAWNS[this.spawnId].label,
      pointerLocked: this.pointerLocked,
      rafActive: this._rafId !== null,
      loopStarts: this._loopCount,
      position: this.camera.position.toArray(),
      feetY: this.feetY,
      vy: this.vy,
      grounded: this.grounded,
      recoveries: this.recoveries,
      doorInRange: Boolean(this.door?.inRange),
      doorOpen: Boolean(this.door?.isOpen),
      yaw: this.yaw,
      pitch: this.pitch,
    };
  }

  resize(width, height) {
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.active) this.onRender(this.camera);
  }

  setSpawn(spawnId) {
    const sp = WALK_SPAWNS[spawnId] || WALK_SPAWNS.outside;
    this.spawnId = sp.id;
    this.feetY = sp.floorY;
    this.vy = 0;
    this.grounded = true;
    this.fixedEyeY = sp.floorY + WALK_CONFIG.eyeHeight;
    this.visualEyeY = this.fixedEyeY;
    this.camera.position.set(sp.position[0], this.visualEyeY, sp.position[2]);
    this.lastSafePos = { x: sp.position[0], feetY: sp.floorY, z: sp.position[2] };

    const dir = new T.Vector3(
      sp.lookAt[0] - sp.position[0],
      sp.lookAt[1] - this.fixedEyeY,
      sp.lookAt[2] - sp.position[2]
    ).normalize();
    this.yaw = Math.atan2(-dir.x, -dir.z);
    this.pitch = T.MathUtils.clamp(
      Math.asin(T.MathUtils.clamp(dir.y, -1, 1)),
      -WALK_CONFIG.maxPitch,
      WALK_CONFIG.maxPitch
    );
    this._applyRotation();
    this.onStateChange(this.getState());
    if (this.active) this.onRender(this.camera);
  }

  interact() {
    if (!this.active || !this.door) return false;
    if (!this.door.isPlayerInRange(this.camera.position.x, this.camera.position.z, this.feetY)) return false;
    this.door.toggle();
    this.onStateChange(this.getState());
    return true;
  }

  look(dx, dy) {
    if (!this.active) return;
    this.yaw -= dx;
    this.pitch = T.MathUtils.clamp(this.pitch - dy, -WALK_CONFIG.maxPitch, WALK_CONFIG.maxPitch);
    this._applyRotation();
  }

  _applyRotation() {
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  step(dt) {
    if (!this.active || dt <= 0) return;

    // Frame-rate-independent touch look (yaw/pitch)
    const lv = this.touch.getLookVelocity();
    if (lv.yaw !== 0 || lv.pitch !== 0) {
      this.look(lv.yaw * dt, lv.pitch * dt);
    }

    let px = this.camera.position.x;
    let pz = this.camera.position.z;

    const dm = this.input.getMoveInput();
    const tm = this.touch.getMoveInput();
    const forward = dm.forward + tm.forward;
    const right = dm.right + tm.right;
    const sprint = dm.sprint || tm.sprint;

    if (forward !== 0 || right !== 0) {
      this._forwardVec.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      this._rightVec.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      this._moveVec.set(0, 0, 0)
        .addScaledVector(this._forwardVec, forward)
        .addScaledVector(this._rightVec, right);

      const len = this._moveVec.length();
      if (len > 0) {
        if (len > 1) this._moveVec.divideScalar(len);
        const speed = sprint ? WALK_CONFIG.sprintSpeed : WALK_CONFIG.walkSpeed;
        const dx = this._moveVec.x * speed * dt;
        const dz = this._moveVec.z * speed * dt;
        const res = this.collider.moveHorizontal(
          px, pz, dx, dz, this.feetY, PLAYER_COLLISION.radius
        );
        px = res.x;
        pz = res.z;
        this.lastCollided = res.collided;
      }
    } else {
      this.lastCollided = false;
    }

    // Vertical gravity, floor grounding & automatic stair step-up/step-down
    const gRes = this.grounding.stepVertical(
      px, pz, this.feetY, this.vy, this.grounded, dt, PLAYER_COLLISION.radius, this.collider
    );
    if (gRes.outOfBounds) {
      px = this.lastSafePos.x;
      pz = this.lastSafePos.z;
      this.feetY = this.lastSafePos.feetY;
      this.vy = 0;
      this.grounded = true;
      this.visualEyeY = this.feetY + WALK_CONFIG.eyeHeight;
      this.recoveries += 1;
    } else {
      this.feetY = gRes.feetY;
      this.vy = gRes.vy;
      this.grounded = gRes.grounded;
      if (this.grounded && this.collider.checkHeadroom(px, pz, this.feetY, PLAYER_COLLISION.radius)) {
        this.lastSafePos = { x: px, feetY: this.feetY, z: pz };
      }
      const targetEyeY = this.feetY + WALK_CONFIG.eyeHeight;
      const alpha = 1 - Math.exp(-16 * dt);
      this.visualEyeY += (targetEyeY - this.visualEyeY) * alpha;
      if (Math.abs(targetEyeY - this.visualEyeY) < 1e-4) this.visualEyeY = targetEyeY;
    }
    this.camera.position.set(px, this.visualEyeY, pz);

    if (this.door) {
      const prevInRange = this.door.inRange;
      this.door.update(dt, px, pz, this.feetY, PLAYER_COLLISION.radius);
      if (this.door.inRange !== prevInRange) this.onStateChange(this.getState());
    }
  }

  enter(spawnId = this.spawnId) {
    if (this.active) return;
    this.active = true;
    this.setSpawn(spawnId);
    this.onEnter(this.camera);
    this.input.enable();
    this.touch.enable();
    window.addEventListener('keydown', this._onInteractKey);
    if (this._rafId === null) {
      this._lastTime = 0;
      this._loopCount += 1;
      this._rafId = requestAnimationFrame(this._tick);
    }
    this.onStateChange(this.getState());
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    window.removeEventListener('keydown', this._onInteractKey);
    this.input.disable();
    this.touch.disable();
    this.onExit();
    this.onStateChange(this.getState());
  }

  toggle(spawnId) {
    if (this.active) this.exit();
    else this.enter(spawnId);
  }
}
