// SINGER-WALK-07B: Left virtual analog joystick + free touch-drag look on right screen half + sensitivity (25-200%)
export function isTouchDevice() {
  return (
    'ontouchstart' in window ||
    (navigator.maxTouchPoints || 0) > 0 ||
    Boolean(window.matchMedia?.('(pointer: coarse)').matches)
  );
}

export class TouchInput {
  constructor(stage, onLook) {
    this.stage = stage;
    this.onLook = onLook || (() => {});
    this.enabled = false;
    this.deadZone = 0.14;
    this.baseSensitivity = 0.0052; // rad per CSS px at 100%
    this.sensitivityPct = 100;     // 25..200%

    this.moveX = 0; // -1..1 (strafe right)
    this.moveY = 0; // -1..1 (forward)
    this.sprint = false;

    this._left = { id: null, cx: 0, cy: 0, maxR: 42 };
    this._look = { id: null, lastX: 0, lastY: 0 };

    // Build self-contained touch HUD inside #stage (hidden until walk mode + touch)
    this.hud = document.createElement('div');
    this.hud.id = 'touchHud';
    this.hud.hidden = true;
    this.hud.innerHTML =
      '<div id="lookPad" aria-label="Свободный обзор пальцем"></div>' +
      '<div class="stick" id="stickMove" aria-label="Движение"><div class="knob"></div></div>' +
      '<button type="button" id="touchSprint" aria-pressed="false">Бег</button>';
    this.stage.appendChild(this.hud);

    this._lookPad = this.hud.querySelector('#lookPad');
    this._elLeft = this.hud.querySelector('#stickMove');
    this._knobLeft = this._elLeft.querySelector('.knob');
    this._btnSprint = this.hud.querySelector('#touchSprint');

    this._onLeftDown = (e) => this._startStick(e);
    this._onLeftMove = (e) => this._moveStick(e);
    this._onLeftUp = (e) => this._endStick(e);

    this._onLookDown = (e) => this._startLook(e);
    this._onLookMove = (e) => this._moveLook(e);
    this._onLookUp = (e) => this._endLook(e);

    this._onSprintDown = (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      e.stopPropagation();
      this.sprint = !this.sprint;
      this._syncSprintBtn();
    };

    this._onReset = () => this.reset();
    this._onVisibility = () => { if (document.hidden) this.reset(); };
  }

  setSensitivityPct(pct) {
    this.sensitivityPct = Math.max(25, Math.min(200, Number(pct) || 100));
    return this.sensitivityPct;
  }

  _syncSprintBtn() {
    this._btnSprint.classList.toggle('on', this.sprint);
    this._btnSprint.setAttribute('aria-pressed', String(this.sprint));
  }

  _applyDeadZone(nx, ny) {
    const mag = Math.hypot(nx, ny);
    if (mag <= this.deadZone) return [0, 0];
    const scaled = Math.min(1, (mag - this.deadZone) / (1 - this.deadZone));
    return [(nx / mag) * scaled, (ny / mag) * scaled];
  }

  _startStick(e) {
    if (!this.enabled || this._left.id !== null) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = this._elLeft.getBoundingClientRect();
    this._left.id = e.pointerId;
    this._left.cx = rect.left + rect.width / 2;
    this._left.cy = rect.top + rect.height / 2;
    this._left.maxR = Math.max(24, rect.width * 0.38);
    try { this._elLeft.setPointerCapture?.(e.pointerId); } catch {}
    this._updateStick(e.clientX, e.clientY);
  }

  _moveStick(e) {
    if (!this.enabled || this._left.id !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    this._updateStick(e.clientX, e.clientY);
  }

  _endStick(e) {
    if (this._left.id !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    this._left.id = null;
    this._knobLeft.style.transform = 'translate(-50%, -50%)';
    this.moveX = 0;
    this.moveY = 0;
  }

  _updateStick(clientX, clientY) {
    let dx = clientX - this._left.cx;
    let dy = clientY - this._left.cy;
    const dist = Math.hypot(dx, dy);
    if (dist > this._left.maxR) {
      dx = (dx / dist) * this._left.maxR;
      dy = (dy / dist) * this._left.maxR;
    }
    this._knobLeft.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;
    const [ax, ay] = this._applyDeadZone(dx / this._left.maxR, dy / this._left.maxR);
    this.moveX = ax;
    this.moveY = -ay;
  }

  // Free direct-displacement touch look on right half of screen (no jump on touch-down, immediate stop on lift)
  _startLook(e) {
    if (!this.enabled || this._look.id !== null || e.pointerId === this._left.id) return;
    e.preventDefault();
    e.stopPropagation();
    this._look.id = e.pointerId;
    this._look.lastX = e.clientX;
    this._look.lastY = e.clientY;
    try { this._lookPad.setPointerCapture?.(e.pointerId); } catch {}
  }

  _moveLook(e) {
    if (!this.enabled || this._look.id !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const dx = e.clientX - this._look.lastX;
    const dy = e.clientY - this._look.lastY;
    this._look.lastX = e.clientX;
    this._look.lastY = e.clientY;
    if (dx !== 0 || dy !== 0) {
      const k = this.baseSensitivity * (this.sensitivityPct / 100);
      this.onLook(dx * k, dy * k);
    }
  }

  _endLook(e) {
    if (this._look.id !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    this._look.id = null;
  }

  reset() {
    this._left.id = null;
    this._look.id = null;
    this.moveX = 0;
    this.moveY = 0;
    this.sprint = false;
    this._knobLeft.style.transform = 'translate(-50%, -50%)';
    this._syncSprintBtn();
  }

  enable() {
    if (this.enabled) return;
    this.enabled = true;
    this.reset();
    this.hud.hidden = !isTouchDevice();

    this._elLeft.addEventListener('pointerdown', this._onLeftDown, { passive: false });
    this._elLeft.addEventListener('pointermove', this._onLeftMove, { passive: false });
    this._elLeft.addEventListener('pointerup', this._onLeftUp, { passive: false });
    this._elLeft.addEventListener('pointercancel', this._onLeftUp, { passive: false });
    this._elLeft.addEventListener('lostpointercapture', this._onLeftUp);

    this._lookPad.addEventListener('pointerdown', this._onLookDown, { passive: false });
    this._lookPad.addEventListener('pointermove', this._onLookMove, { passive: false });
    this._lookPad.addEventListener('pointerup', this._onLookUp, { passive: false });
    this._lookPad.addEventListener('pointercancel', this._onLookUp, { passive: false });
    this._lookPad.addEventListener('lostpointercapture', this._onLookUp);

    this._btnSprint.addEventListener('pointerdown', this._onSprintDown, { passive: false });
    window.addEventListener('blur', this._onReset);
    document.addEventListener('visibilitychange', this._onVisibility);
    window.addEventListener('orientationchange', this._onReset);
    window.addEventListener('resize', this._onReset);
  }

  disable() {
    if (!this.enabled) return;
    this.enabled = false;
    this.reset();
    this.hud.hidden = true;

    this._elLeft.removeEventListener('pointerdown', this._onLeftDown);
    this._elLeft.removeEventListener('pointermove', this._onLeftMove);
    this._elLeft.removeEventListener('pointerup', this._onLeftUp);
    this._elLeft.removeEventListener('pointercancel', this._onLeftUp);
    this._elLeft.removeEventListener('lostpointercapture', this._onLeftUp);

    this._lookPad.removeEventListener('pointerdown', this._onLookDown);
    this._lookPad.removeEventListener('pointermove', this._onLookMove);
    this._lookPad.removeEventListener('pointerup', this._onLookUp);
    this._lookPad.removeEventListener('pointercancel', this._onLookUp);
    this._lookPad.removeEventListener('lostpointercapture', this._onLookUp);

    this._btnSprint.removeEventListener('pointerdown', this._onSprintDown);
    window.removeEventListener('blur', this._onReset);
    document.removeEventListener('visibilitychange', this._onVisibility);
    window.removeEventListener('orientationchange', this._onReset);
    window.removeEventListener('resize', this._onReset);
  }

  getMoveInput() {
    return { forward: this.moveY, right: this.moveX, sprint: this.sprint };
  }
}
