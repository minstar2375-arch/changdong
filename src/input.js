import { clamp } from './util.js';

/** 키보드, 마우스, 터치 입력을 한곳에 모은다 */
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.enabled = false;
    this.keys = new Set();
    this.joy = { x: 0, y: 0, id: null };
    this.runToggle = false;
    this.camDX = 0;           // 이번 프레임에 쌓인 화면 회전 입력(px)
    this.camDY = 0;
    this.zoom = 0;            // 이번 프레임에 쌓인 확대·축소 입력
    this.lastCamInput = -10;  // 마지막 화면 회전 시각(초)
    this.queue = [];          // jump, sit, wave, dance, mute
    this.pointers = new Map();
    this.pinch = 0;
    this.isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => { this.keys.clear(); this.pointers.clear(); this.resetJoy(); });

    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    const up = (e) => this.onUp(e);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom += e.deltaY * 0.01; }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.joyEl = document.getElementById('joy');
    this.knob = document.getElementById('joy-knob');
    this.joyEl.addEventListener('pointerdown', (e) => this.joyDown(e));
    this.joyEl.addEventListener('pointermove', (e) => this.joyMove(e));
    const joyUp = (e) => { if (e.pointerId === this.joy.id) this.resetJoy(); };
    this.joyEl.addEventListener('pointerup', joyUp);
    this.joyEl.addEventListener('pointercancel', joyUp);
  }

  now() { return performance.now() / 1000; }

  onKey(e, down) {
    if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    const k = e.code;
    const used = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyC', 'Digit1', 'Digit2', 'KeyM'];
    if (!used.includes(k)) return;
    e.preventDefault();
    if (!this.enabled) return;
    if (down) {
      if (!e.repeat) {
        if (k === 'Space') this.queue.push('jump');
        if (k === 'KeyC') this.queue.push('sit');
        if (k === 'Digit1') this.queue.push('wave');
        if (k === 'Digit2') this.queue.push('dance');
        if (k === 'KeyM') this.queue.push('mute');
      }
      this.keys.add(k);
    } else {
      this.keys.delete(k);
    }
  }

  onDown(e) {
    if (!this.enabled) return;
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* 포인터가 이미 사라진 경우 */ }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) this.pinch = this.pinchDist();
  }

  onMove(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    if (this.pointers.size === 1) {
      this.camDX += e.clientX - p.x;
      this.camDY += e.clientY - p.y;
      this.lastCamInput = this.now();
    }
    p.x = e.clientX; p.y = e.clientY;
    if (this.pointers.size === 2) {
      const d = this.pinchDist();
      if (this.pinch > 0) this.zoom += (this.pinch - d) * 0.02;
      this.pinch = d;
      this.lastCamInput = this.now();
    }
  }

  onUp(e) {
    this.pointers.delete(e.pointerId);
    this.pinch = 0;
  }

  pinchDist() {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  joyDown(e) {
    if (!this.enabled) return;
    e.preventDefault();
    this.joy.id = e.pointerId;
    try { this.joyEl.setPointerCapture(e.pointerId); } catch { /* 포인터가 이미 사라진 경우 */ }
    this.joyMove(e);
  }

  joyMove(e) {
    if (e.pointerId !== this.joy.id) return;
    const r = this.joyEl.getBoundingClientRect();
    const max = r.width / 2 - 20;
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
    this.joy.x = dx / max;
    this.joy.y = -dy / max;
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  resetJoy() {
    this.joy.id = null; this.joy.x = 0; this.joy.y = 0;
    if (this.knob) this.knob.style.transform = 'translate(0px, 0px)';
  }

  /** 이동 입력. x: 오른쪽(+), y: 앞(+), 크기 0~1 */
  move() {
    let x = this.joy.x, y = this.joy.y;
    const k = this.keys;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    if (len < 0.12) { x = 0; y = 0; }
    return { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
  }

  get running() {
    return this.runToggle || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  /** 프레임 끝에 호출: 누적 입력을 비운다 */
  endFrame() {
    this.camDX = 0; this.camDY = 0; this.zoom = 0;
    this.queue.length = 0;
  }
}
