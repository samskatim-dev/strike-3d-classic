// STRIKE 3D — input: keyboard + mouse (pointer lock) + touch (joystick, look drag, buttons)
// plus a debug override layer used by the automated browser tests.
export class Input {
  constructor(dom) {
    this.dom = dom;
    this.keys = new Set();
    this.lookDX = 0; this.lookDY = 0;
    this.pendingJump = false;
    this.pendingReload = false;
    this.fire = false;
    this.ads = false;
    this.crouchToggle = false;
    this.stick = { x: 0, y: 0 };
    this.locked = false;
    this.touchFire = false;
    this.touchAds = false;
    this.touchSprint = false;
    this.dbg = {
      active: false, moveX: 0, moveY: 0, sprint: false, crouch: false, ads: false,
      fire: false, jump: false, reload: false, lookDX: 0, lookDY: 0,
    };

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'Space') { this.pendingJump = true; e.preventDefault(); }
      if (e.code === 'KeyR') this.pendingReload = true;
      if (e.code === 'KeyC' || e.code === 'ControlLeft') this.crouchToggle = !this.crouchToggle;
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.fire = false; this.ads = false; });

    // mouse look with pointer lock
    dom.addEventListener('click', () => {
      if (!this.locked && dom.requestPointerLock) { try { dom.requestPointerLock(); } catch (e) {} }
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === dom;
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.lookDX += e.movementX || 0;
      this.lookDY += e.movementY || 0;
    });
    window.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0) this.fire = true;
      if (e.button === 2) this.ads = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.fire = false;
      if (e.button === 2) this.ads = false;
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());

    // ---- touch: joystick ----
    const stickEl = document.getElementById('stick');
    const knobEl = document.getElementById('knob');
    if (stickEl && knobEl) {
      let pid = null;
      const set = (e) => {
        const r = stickEl.getBoundingClientRect();
        let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
        let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
        const len = Math.hypot(dx, dy);
        if (len > 1) { dx /= len; dy /= len; }
        this.stick.x = dx; this.stick.y = dy;
        knobEl.style.transform = `translate(${dx * 34}px, ${dy * 34}px)`;
      };
      stickEl.addEventListener('pointerdown', (e) => { pid = e.pointerId; stickEl.setPointerCapture(e.pointerId); set(e); e.preventDefault(); });
      stickEl.addEventListener('pointermove', (e) => { if (e.pointerId === pid) set(e); });
      const end = (e) => { if (e.pointerId !== pid) return; pid = null; this.stick.x = 0; this.stick.y = 0; knobEl.style.transform = 'translate(0,0)'; };
      stickEl.addEventListener('pointerup', end);
      stickEl.addEventListener('pointercancel', end);
    }

    // ---- touch: look drag on the right side of the screen ----
    let lookPid = null, lastX = 0, lastY = 0;
    dom.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      if (e.clientX < window.innerWidth * 0.42) return; // left side is the joystick area
      lookPid = e.pointerId; lastX = e.clientX; lastY = e.clientY;
    });
    dom.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookPid) return;
      this.lookDX += (e.clientX - lastX) * 1.25;
      this.lookDY += (e.clientY - lastY) * 1.25;
      lastX = e.clientX; lastY = e.clientY;
    });
    const endLook = (e) => { if (e.pointerId === lookPid) lookPid = null; };
    dom.addEventListener('pointerup', endLook);
    dom.addEventListener('pointercancel', endLook);

    // ---- touch buttons ----
    const bind = (id, down, up) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); down(); });
      if (up) {
        el.addEventListener('pointerup', (e) => { e.preventDefault(); e.stopPropagation(); up(); });
        el.addEventListener('pointercancel', () => up());
      }
    };
    bind('btn-fire', () => { this.touchFire = true; }, () => { this.touchFire = false; });
    bind('btn-jump', () => { this.pendingJump = true; });
    bind('btn-reload', () => { this.pendingReload = true; });
    bind('btn-crouch', () => { this.crouchToggle = !this.crouchToggle; });
    bind('btn-ads', () => { this.touchAds = true; }, () => { this.touchAds = false; });
    bind('btn-sprint', () => { this.touchSprint = !this.touchSprint; });
  }

  sample() {
    const d = this.dbg;
    let moveX = 0, moveY = 0;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveY += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveY -= 1;
    moveX += this.stick.x;
    moveY += -this.stick.y;
    const l = Math.hypot(moveX, moveY);
    if (l > 1) { moveX /= l; moveY /= l; }

    const out = {
      moveX,
      moveY,
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint,
      crouch: this.crouchToggle,
      ads: this.ads || this.touchAds,
      firing: this.fire || this.touchFire,
      jump: this.pendingJump,
      reload: this.pendingReload,
      lookDX: this.lookDX,
      lookDY: this.lookDY,
    };
    this.pendingJump = false;
    this.pendingReload = false;
    this.lookDX = 0; this.lookDY = 0;

    if (d.active) {
      if (d.moveX !== 0 || d.moveY !== 0) { out.moveX = d.moveX; out.moveY = d.moveY; }
      out.sprint = d.sprint;
      out.crouch = d.crouch;
      out.ads = d.ads;
      out.firing = d.fire;
      if (d.jump) { out.jump = true; d.jump = false; }
      if (d.reload) { out.reload = true; d.reload = false; }
      if (d.lookDX || d.lookDY) { out.lookDX += d.lookDX; out.lookDY += d.lookDY; d.lookDX = 0; d.lookDY = 0; }
    }
    return out;
  }
}
