import { DEFAULT_BINDINGS, normalizeBindings } from './Bindings.js';

/**
 * Centralised raw input. Gameplay reads from this object; menus and modals
 * are DOM-driven, which keeps keyboard handling predictable.
 *
 * Player intent is expressed as bindable actions (move, reload, interact...).
 * Pointer lock is requested with `unadjustedMovement` first and falls back to a
 * plain request when the browser rejects the option, which is what Chrome does
 * on platforms without raw mouse support.
 */
export class Input {
  constructor(element) {
    this.element = element;
    this.locked = false;
    this.lockState = 'idle';
    this.lastLockError = null;
    this.rawMouseSupported = null;
    this.keys = new Set();
    this.pressedKeys = new Set();
    this.mouse = { left: false, right: false, leftPressed: false, rightPressed: false };
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.enabled = false;
    this.bindings = { ...DEFAULT_BINDINGS };
    this._actionByCode = new Map();
    this._setBindings(this.bindings);
    this.onLockChange = null;
    this.onLockError = null;
    this._lockWaiter = null;
    this._lockPromise = null;
    this._bind();
  }

  setBindings(bindings) {
    this.bindings = normalizeBindings(bindings);
    this._setBindings(this.bindings);
    return { ...this.bindings };
  }

  _setBindings(bindings) {
    this._actionByCode = new Map();
    for (const [action, code] of Object.entries(bindings)) {
      if (code) this._actionByCode.set(code, action);
    }
    this._preventCodes = new Set([...this._actionByCode.keys(), 'Tab']);
  }

  _bind() {
    this._onKeyDown = (event) => {
      const code = event.code;
      if (this.locked && this._preventCodes.has(code)) event.preventDefault();
      if (!event.repeat) this.pressedKeys.add(code);
      this.keys.add(code);
    };

    this._onKeyUp = (event) => {
      this.keys.delete(event.code);
    };

    this._onMouseDown = (event) => {
      if (!this.locked) return;
      if (event.button === 0) {
        this.mouse.left = true;
        this.mouse.leftPressed = true;
      }
      if (event.button === 2) {
        this.mouse.right = true;
        this.mouse.rightPressed = true;
      }
    };

    this._onMouseUp = (event) => {
      if (event.button === 0) this.mouse.left = false;
      if (event.button === 2) this.mouse.right = false;
    };

    this._onMouseMove = (event) => {
      if (!this.locked) return;
      this.mouseDX += event.movementX || 0;
      this.mouseDY += event.movementY || 0;
    };

    this._onWheel = (event) => {
      if (!this.locked) return;
      event.preventDefault();
      this.wheel += Math.sign(event.deltaY);
    };

    this._onContextMenu = (event) => {
      if (this.locked) event.preventDefault();
    };

    this._onBlur = () => this.releaseAll();

    this._onPointerLockChange = () => {
      const locked = document.pointerLockElement === this.element;
      if (locked === this.locked) return;
      this.locked = locked;
      this.lockState = locked ? 'locked' : 'idle';
      document.body.classList.toggle('is-locked', locked);
      if (!locked) {
        this.releaseAll();
      } else {
        // The click that grants pointer lock may still be in flight. Do not
        // treat it as a held trigger once the viewport is captured.
        this.mouse.left = false;
        this.mouse.right = false;
        this.mouse.leftPressed = false;
        this.mouse.rightPressed = false;
      }
      this._settleWaiter(locked);
      if (this.onLockChange) this.onLockChange(locked);
    };

    this._onPointerLockError = () => {
      // The error event fires for the option-object request as well. The
      // fallback attempt is made in requestLock(), so this must not abort it.
      if (this.onLockError && this.lockState !== 'requesting') this.onLockError(this.lastLockError);
    };

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('wheel', this._onWheel, { passive: false });
    window.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    document.addEventListener('pointerlockerror', this._onPointerLockError);
  }

  _settleWaiter(result) {
    const waiter = this._lockWaiter;
    if (!waiter) return;
    this._lockWaiter = null;
    waiter(result);
  }

  _waitForLock(timeout = 900) {
    if (document.pointerLockElement === this.element) {
      return { promise: Promise.resolve(true), cancel: () => {} };
    }
    let settle = () => {};
    let timer = 0;
    const onChange = () => settle(document.pointerLockElement === this.element);
    const onError = () => settle(false);
    const cleanup = () => {
      clearTimeout(timer);
      document.removeEventListener('pointerlockchange', onChange);
      document.removeEventListener('pointerlockerror', onError);
      if (this._lockWaiter === settle) this._lockWaiter = null;
    };
    const promise = new Promise((resolve) => {
      settle = (value) => {
        cleanup();
        resolve(Boolean(value));
      };
      document.addEventListener('pointerlockchange', onChange);
      document.addEventListener('pointerlockerror', onError);
      timer = window.setTimeout(
        () => settle(document.pointerLockElement === this.element),
        timeout,
      );
      this._lockWaiter = settle;
    });
    return { promise, cancel: () => settle(false) };
  }

  /**
   * One lock attempt. `raw` requests unadjusted (raw) movement; browsers that
   * do not support it reject the options object, so the caller retries plain.
   */
  async _attemptLock(raw) {
    if (typeof this.element.requestPointerLock !== 'function') {
      this.lastLockError = 'unsupported';
      return false;
    }
    const waiter = this._waitForLock(raw ? 650 : 1000);
    try {
      const promise = raw
        ? this.element.requestPointerLock({ unadjustedMovement: true })
        : this.element.requestPointerLock();
      if (promise && typeof promise.then === 'function') {
        await promise;
        if (raw) this.rawMouseSupported = true;
        return await waiter.promise;
      }
      // Firefox/Safari historically returned undefined; the waiter resolves on
      // pointerlockchange or the timeout.
      return await waiter.promise;
    } catch (error) {
      if (this._lockWaiter) this._settleWaiter(false);
      waiter.cancel();
      this.lastLockError = error?.name || 'lock-rejected';
      if (raw) this.rawMouseSupported = false;
      return false;
    }
  }

  /**
   * Capture the mouse, preferring raw movement. A failed option request falls
   * back to the unparameterised call inside the same user gesture, so pointer
   * lock still works on browsers without `unadjustedMovement`.
   */
  async requestLock() {
    if (document.pointerLockElement === this.element) {
      this.locked = true;
      this.lockState = 'locked';
      return true;
    }
    if (this._lockPromise) return this._lockPromise;
    this.lockState = 'requesting';
    this.lastLockError = null;
    this._lockPromise = (async () => {
      if (await this._attemptLock(true)) {
        this.lockState = 'locked';
        this.lastLockError = null;
        return true;
      }
      // Chrome rejects `unadjustedMovement` when it is unavailable. Retry the
      // standard request immediately; the transient user activation is still
      // valid inside the original click/tap handler.
      if (await this._attemptLock(false)) {
        this.lockState = 'locked';
        this.lastFallbackReason = this.lastLockError;
        this.lastLockError = null;
        return true;
      }
      this.lockState = 'error';
      if (this.onLockError) this.onLockError(this.lastLockError);
      return false;
    })().finally(() => {
      this._lockPromise = null;
    });
    return this._lockPromise;
  }

  exitLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  get supportsPointerLock() {
    return typeof this.element?.requestPointerLock === 'function';
  }

  /* ------------------------------------------------------------------ */
  /* Key lookups                                                        */
  /* ------------------------------------------------------------------ */

  isDown(code) {
    return this.keys.has(code);
  }

  wasPressed(code) {
    return this.pressedKeys.has(code);
  }

  codeFor(action) {
    return this.bindings[action] || null;
  }

  actionDown(action) {
    const code = this.bindings[action];
    if (code) {
      if (this.keys.has(code)) return true;
      // Sprint accepts either physical Shift key unless remapped elsewhere.
      if (action === 'sprint' && (code === 'ShiftLeft' || code === 'ShiftRight')) {
        return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      }
    }
    return false;
  }

  actionPressed(action) {
    const code = this.bindings[action];
    return Boolean(code) && this.pressedKeys.has(code);
  }

  consumeMouseDelta() {
    const delta = { x: this.mouseDX, y: this.mouseDY };
    this.mouseDX = 0;
    this.mouseDY = 0;
    return delta;
  }

  consumeWheel() {
    const value = this.wheel;
    this.wheel = 0;
    return value;
  }

  releaseAll() {
    this.keys.clear();
    this.pressedKeys.clear();
    this.mouse.left = false;
    this.mouse.right = false;
    this.mouse.leftPressed = false;
    this.mouse.rightPressed = false;
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
  }

  endFrame() {
    this.pressedKeys.clear();
    this.mouse.leftPressed = false;
    this.mouse.rightPressed = false;
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    document.removeEventListener('pointerlockerror', this._onPointerLockError);
  }
}
