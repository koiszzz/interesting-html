// Unified input layer: Keyboard, Gamepad, and Two-Thumb Touch with 120 ms input buffering.
import { INPUT_BUFFER_MS } from './config.js';

export class InputManager {
  constructor() {
    this.keys = new Set();
    this.bufferedAt = {
      roll: -Infinity,
      reach: -Infinity,
      open: -Infinity,
      pause: -Infinity,
      slowmo: -Infinity,
    };
    this.touchActive = false;
    this.touchVec = { x: 0, y: 0 };
    this.touchPointerId = null;
    this.touchCenter = { x: 0, y: 0 };
    this.touchRadius = 46;
    this.prevPadButtons = new Set();
    this.lastAnyInputMs = 0;

    this.onFirstGesture = null;
    this.onPauseToggle = null;
    this.onSlowMoToggle = null;
    this._gestureFired = false;

    this.stickEl = document.getElementById('touch-stick');
    this.knobEl = document.getElementById('touch-knob');
    this.actionBtn = document.getElementById('touch-action');
    this.rollBtn = document.getElementById('touch-roll');
    this.actionLabel = document.getElementById('touch-action-label');
    this.touchUiEl = document.getElementById('touch-ui');

    this._bindEvents();
  }

  _fireGesture() {
    if (!this._gestureFired && this.onFirstGesture) {
      this._gestureFired = true;
      this.onFirstGesture();
    }
  }

  _buffer(action) {
    this.bufferedAt[action] = performance.now();
    this.lastAnyInputMs = this.bufferedAt[action];
  }

  consumeBuffered(action, nowMs = performance.now()) {
    const t = this.bufferedAt[action];
    if (nowMs - t <= INPUT_BUFFER_MS) {
      this.bufferedAt[action] = -Infinity;
      return true;
    }
    return false;
  }

  peekBuffered(action, nowMs = performance.now()) {
    return nowMs - this.bufferedAt[action] <= INPUT_BUFFER_MS;
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      this._fireGesture();
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (!this.keys.has(code)) {
        if (code === 'Space') this._buffer('roll');
        else if (code === 'KeyB') this._buffer('reach');
        else if (code === 'KeyE') this._buffer('open');
        else if (code === 'Escape' || code === 'KeyP') {
          if (this.onPauseToggle) this.onPauseToggle();
        } else if (code === 'KeyT') {
          if (this.onSlowMoToggle) this.onSlowMoToggle();
        }
      }
      this.keys.add(code);
    }, { passive: false });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchVec.x = 0;
      this.touchVec.y = 0;
      this._updateKnob();
    });

    // Detect touch devices
    window.addEventListener('touchstart', () => {
      this._fireGesture();
      this.touchActive = true;
    }, { passive: true, once: true });

    // Touch thumb stick
    if (this.stickEl) {
      this.stickEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this._fireGesture();
        this.touchActive = true;
        this.touchPointerId = e.pointerId;
        const rect = this.stickEl.getBoundingClientRect();
        this.touchCenter.x = rect.left + rect.width * 0.5;
        this.touchCenter.y = rect.top + rect.height * 0.5;
        this.touchRadius = Math.max(30, rect.width * 0.42);
        this.stickEl.setPointerCapture(e.pointerId);
        this._moveStick(e.clientX, e.clientY);
      });

      this.stickEl.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.touchPointerId) return;
        this._moveStick(e.clientX, e.clientY);
      });

      const endStick = (e) => {
        if (e.pointerId !== this.touchPointerId) return;
        this.touchPointerId = null;
        this.touchVec.x = 0;
        this.touchVec.y = 0;
        this._updateKnob();
      };
      this.stickEl.addEventListener('pointerup', endStick);
      this.stickEl.addEventListener('pointercancel', endStick);
    }

    if (this.actionBtn) {
      this.actionBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this._fireGesture();
        if (this.actionBtn.dataset.mode === 'pull') {
          this._buffer('open');
        } else {
          this._buffer('reach');
        }
      });
    }

    if (this.rollBtn) {
      this.rollBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this._fireGesture();
        this._buffer('roll');
      });
    }
  }

  _moveStick(cx, cy) {
    let dx = (cx - this.touchCenter.x) / this.touchRadius;
    let dy = (cy - this.touchCenter.y) / this.touchRadius;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    this.touchVec.x = Math.abs(dx) < 0.08 ? 0 : dx;
    this.touchVec.y = Math.abs(dy) < 0.08 ? 0 : dy;
    this._updateKnob();
  }

  _updateKnob() {
    if (!this.knobEl) return;
    const ox = this.touchVec.x * 28;
    const oy = this.touchVec.y * 28;
    this.knobEl.style.transform = `translate(calc(-50% + ${ox.toFixed(1)}px), calc(-50% + ${oy.toFixed(1)}px))`;
  }

  setTouchMode(visible, mode = 'grab', ready = false) {
    if (!this.touchUiEl) return;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const compact = window.innerWidth <= 900 || (coarse && this.touchActive);
    this.touchUiEl.classList.toggle('hidden', !(visible && compact));
    if (this.actionBtn && this.actionLabel) {
      this.actionBtn.dataset.mode = mode;
      this.actionLabel.textContent = mode === 'pull' ? 'PULL' : 'GRAB';
      this.actionBtn.classList.toggle('ready', ready);
    }
  }

  sample(invertPitch = false) {
    let bank = 0;
    let pitch = 0; // +1 = down (dive), -1 = up (flare)

    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) bank -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) bank += 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) pitch += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) pitch -= 1;

    // Touch contribution
    bank += this.touchVec.x;
    pitch += this.touchVec.y;

    // Gamepad API
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (!p) continue;
      const ax = p.axes[0] || 0;
      const ay = p.axes[1] || 0;
      if (Math.abs(ax) > 0.14) bank += ax;
      if (Math.abs(ay) > 0.14) pitch += ay;

      const pressed = (idx) => Boolean(p.buttons[idx]?.pressed);
      const checkEdge = (idx, key, action) => {
        const down = pressed(idx);
        const id = `${i}:${key}`;
        if (down && !this.prevPadButtons.has(id)) {
          this.prevPadButtons.add(id);
          if (action === 'pause') this.onPauseToggle?.();
          else this._buffer(action);
        } else if (!down) {
          this.prevPadButtons.delete(id);
        }
      };
      checkEdge(0, 'A', 'roll');
      checkEdge(2, 'X', 'reach');
      checkEdge(1, 'B', 'reach');
      checkEdge(3, 'Y', 'open');
      checkEdge(5, 'RB', 'open');
      checkEdge(9, 'START', 'pause');
      break;
    }

    bank = Math.max(-1, Math.min(1, bank));
    pitch = Math.max(-1, Math.min(1, pitch));
    if (invertPitch) pitch = -pitch;

    return { bank, pitch };
  }
}
