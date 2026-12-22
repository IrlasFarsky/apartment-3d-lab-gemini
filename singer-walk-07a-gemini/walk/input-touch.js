// SINGER-WALK-03: Dual virtual joysticks + sprint button for touch devices
export function isTouchDevice() {
  return (
    'ontouchstart' in window ||
    (navigator.maxTouchPoints || 0) > 0 ||
    Boolean(window.matchMedia?.('(pointer: coarse)').matches)
  );
}

export class TouchInput {
  constructor(stage) {
    this.stage = stage;
    this.enabled = false;
    this.deadZone = 0.14;
    this.yawRate = 2.0;   // rad/s at full deflection
    this.pitchRate = 1.4; // rad/s at full deflection

    this.moveX = 0; // -1..1 (strafe right)
    this.moveY = 0; // -1..1 (forward)
    this.lookX = 0; // -1..1 (yaw right)
    this.lookY = 0; // -1..1 (pitch down)
    this.sprint = false;

    this._left = { id: null, cx: 0, cy: 0, maxR: 42 };
    this._right = { id: null, cx: 0, cy: 0, maxR: 42 };

    // Build self-contained touch HUD inside #stage (hidden until walk mode + touch)
    this.hud = document.createElement('div');
    this.hud.id = 'touchHud';
    this.hud.hidden = true;
    this.hud.innerHTML =
      '<div class="stick" id="stickMove" aria-label="Движение"><div class="knob"></div></div>' +
      '<button type="button" id="touchSprint" aria-pressed="false">Бег</button>' +
      '<div class="stick" id="stickLook" aria-label="Обзор"><div class="knob"></div></div>';
    this.stage.appendChild(this.hud);

    this._elLeft = this.hud.querySelector('#stickMove');
    this._knobLeft = this._elLeft.querySelector('.knob');
    this._elRight = this.hud.querySelector('#stickLook');
    this._knobRight = this._elRight.querySelector('.knob');
    this._btnSprint = this.hud.querySelector('#touchSprint');

    this._onLeftDown = (e) => this._startStick(e, this._left, this._elLeft, this._knobLeft, 'move');
    this._onLeftMove = (e) => this._moveStick(e, this._left, this._knobLeft, 'move');
    this._onLeftUp = (e) => this._endStick(e, this._left, this._knobLeft, 'move');

    this._onRightDown = (e) => this._startStick(e, this._right, this._elRight, this._knobRight, 'look');
    this._onRightMove = (e) => this._moveStick(e, this._right, this._knobRight, 'look');
    this._onRightUp = (e) => this._endStick(e, this._right, this._knobRight, 'look');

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

  _startStick(e, st, el, knob, kind) {
    if (!this.enabled || st.id !== null) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = el.getBoundingClientRect();
    st.id = e.pointerId;
    st.cx = rect.left + rect.width / 2;
    st.cy = rect.top + rect.height / 2;
    st.maxR = Math.max(24, rect.width * 0.38);
    try { el.setPointerCapture?.(e.pointerId); } catch {}
    this._updateStick(e.clientX, e.clientY, st, knob, kind);
  }

  _moveStick(e, st, knob, kind) {
    if (!this.enabled || st.id !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    this._updateStick(e.clientX, e.clientY, st, knob, kind);
  }

  _endStick(e, st, knob, kind) {
    if (st.id !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    st.id = null;
    knob.style.transform = 'translate(-50%, -50%)';
    if (kind === 'move') { this.moveX = 0; this.moveY = 0; }
    else { this.lookX = 0; this.lookY = 0; }
  }

  _updateStick(clientX, clientY, st, knob, kind) {
    let dx = clientX - st.cx;
    let dy = clientY - st.cy;
    const dist = Math.hypot(dx, dy);
    if (dist > st.maxR) {
      dx = (dx / dist) * st.maxR;
      dy = (dy / dist) * st.maxR;
    }
    knob.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;
    const [ax, ay] = this._applyDeadZone(dx / st.maxR, dy / st.maxR);
    if (kind === 'move') {
      this.moveX = ax;
      this.moveY = -ay; // up on stick = forward (+1)
    } else {
      this.lookX = ax;
      this.lookY = ay;
    }
  }

  reset() {
    this._left.id = null;
    this._right.id = null;
    this.moveX = 0;
    this.moveY = 0;
    this.lookX = 0;
    this.lookY = 0;
    this.sprint = false;
    this._knobLeft.style.transform = 'translate(-50%, -50%)';
    this._knobRight.style.transform = 'translate(-50%, -50%)';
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

    this._elRight.addEventListener('pointerdown', this._onRightDown, { passive: false });
    this._elRight.addEventListener('pointermove', this._onRightMove, { passive: false });
    this._elRight.addEventListener('pointerup', this._onRightUp, { passive: false });
    this._elRight.addEventListener('pointercancel', this._onRightUp, { passive: false });
    this._elRight.addEventListener('lostpointercapture', this._onRightUp);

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

    this._elRight.removeEventListener('pointerdown', this._onRightDown);
    this._elRight.removeEventListener('pointermove', this._onRightMove);
    this._elRight.removeEventListener('pointerup', this._onRightUp);
    this._elRight.removeEventListener('pointercancel', this._onRightUp);
    this._elRight.removeEventListener('lostpointercapture', this._onRightUp);

    this._btnSprint.removeEventListener('pointerdown', this._onSprintDown);
    window.removeEventListener('blur', this._onReset);
    document.removeEventListener('visibilitychange', this._onVisibility);
    window.removeEventListener('orientationchange', this._onReset);
    window.removeEventListener('resize', this._onReset);
  }

  getMoveInput() {
    return { forward: this.moveY, right: this.moveX, sprint: this.sprint };
  }

  getLookVelocity() {
    return { yaw: this.lookX * this.yawRate, pitch: this.lookY * this.pitchRate };
  }
}
