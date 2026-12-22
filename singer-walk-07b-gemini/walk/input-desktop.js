// SINGER-WALK-02: Desktop keyboard (WASD/Arrows/Shift) + Pointer Lock & fallback mouse drag
export class DesktopInput {
  constructor(canvas, onLook, onLockChange) {
    this.canvas = canvas;
    this.onLook = onLook;
    this.onLockChange = onLockChange || (() => {});
    this.enabled = false;
    this.keys = new Set();
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.sensitivity = 0.0022;
    this.dragSensitivity = 0.0036;

    this._onKeyDown = (e) => {
      if (!this.enabled) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this._onBlur = () => {
      this.clearKeys();
      this.dragging = false;
    };

    this._onVisibility = () => {
      if (document.hidden) {
        this.clearKeys();
        this.dragging = false;
      }
    };

    this._onPointerLockChange = () => {
      const locked = document.pointerLockElement === this.canvas;
      if (!locked) this.clearKeys();
      this.onLockChange(locked);
    };

    this._onMouseMove = (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === this.canvas) {
        this.onLook(e.movementX * this.sensitivity, e.movementY * this.sensitivity);
      } else if (this.dragging) {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.onLook(dx * this.dragSensitivity, dy * this.dragSensitivity);
      }
    };

    this._onMouseDown = (e) => {
      if (!this.enabled || e.button !== 0) return;
      if (document.pointerLockElement !== this.canvas) {
        // Try Pointer Lock on primary click; if blocked/unsupported, drag fallback activates immediately
        try {
          const p = this.canvas.requestPointerLock?.();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch {}
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      }
    };

    this._onMouseUp = () => {
      this.dragging = false;
    };
  }

  enable() {
    if (this.enabled) return;
    this.enabled = true;
    this.clearKeys();
    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('visibilitychange', this._onVisibility);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    window.addEventListener('mousemove', this._onMouseMove);
    this.canvas.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
  }

  disable() {
    if (!this.enabled) return;
    this.enabled = false;
    this.clearKeys();
    this.dragging = false;
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('visibilitychange', this._onVisibility);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    window.removeEventListener('mousemove', this._onMouseMove);
    this.canvas.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    if (document.pointerLockElement === this.canvas) {
      try { document.exitPointerLock?.(); } catch {}
    }
    this.onLockChange(false);
  }

  clearKeys() {
    this.keys.clear();
  }

  getMoveInput() {
    const forward = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0)
                  - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const right   = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0)
                  - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const sprint  = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    return { forward, right, sprint };
  }
}
