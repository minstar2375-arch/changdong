import * as THREE from 'three';
import { mulberry32 } from './util.js';

/*
 * 건물 겉면 그림을 모두 여기서 직접 그린다.
 * 거리뷰 사진은 쓰지 않는다. 실제 가게 이름, 간판 색, 재질만 참고해 새로 그린 그림이다.
 */

const KO = '"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic","Nanum Gothic",sans-serif';
const FONT = {
  sans: (px) => `800 ${px}px ${KO}`,
  serif: (px) => `700 ${px}px "Nanum Myeongjo","AppleMyungjo","Batang",Georgia,serif`,
  script: (px) => `italic 700 ${px}px "Snell Roundhand","Segoe Script","Brush Script MT",Georgia,${KO}`,
  brush: (px) => `900 ${px}px "Nanum Brush Script","AppleMyungjo","Batang",serif`,
};

function fitText(c, text, cx, cy, maxW, px, font = 'sans', color = '#fff', outline = null) {
  const f = FONT[font] || FONT.sans;
  c.font = f(px);
  const w = c.measureText(text).width;
  if (w > maxW) { px = Math.max(8, (px * maxW) / w); c.font = f(px); }
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if (outline) { c.lineWidth = px * 0.16; c.strokeStyle = outline; c.lineJoin = 'round'; c.strokeText(text, cx, cy); }
  c.fillStyle = color;
  c.fillText(text, cx, cy);
  return px;
}

function finish(canvas, { repeatS = false } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeatS) t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------- 윗층 외벽
export const WALL = { tile: 0, stucco: 1, brick: 2, brickArch: 3, glassBlue: 4, glassDark: 5, concrete: 6, blank: 7 };
export const WALL_ROWS = 8;
export const WALL_SPAN = 25.6;          // 텍스처 가로 한 장이 덮는 길이(m). 3.2m 창 8칸

/** 외벽 줄 r의 세로 UV 범위 [아래, 위] */
export function wallV(r) {
  const e = 1.5 / 1024;
  return [1 - (r + 1) / WALL_ROWS + e, 1 - r / WALL_ROWS - e];
}

function bricks(c, x, y, w, h, base, rng) {
  c.fillStyle = base;
  c.fillRect(x, y, w, h);
  const tones = ['rgba(0,0,0,0.10)', 'rgba(255,220,190,0.10)', 'rgba(60,20,10,0.14)', 'rgba(255,255,255,0.05)'];
  for (let r = 0; r * 8 < h; r++) {
    const off = r % 2 ? 8 : 0;
    for (let bx = -off; bx < w; bx += 16) {
      if (rng() < 0.45) {
        c.fillStyle = tones[Math.floor(rng() * tones.length)];
        c.fillRect(x + Math.max(0, bx), y + r * 8, Math.min(16, w - Math.max(0, bx)), 8);
      }
    }
  }
  c.fillStyle = 'rgba(235,215,195,0.30)';
  for (let r = 0; r * 8 <= h; r++) c.fillRect(x, y + r * 8, w, 1);
  for (let r = 0; r * 8 < h; r++) {
    const off = r % 2 ? 8 : 0;
    for (let bx = off; bx < w; bx += 16) c.fillRect(x + bx, y + r * 8, 1, 8);
  }
}

function glassFill(c, x, y, w, h, a = '#40566a', b = '#7690a3') {
  const g = c.createLinearGradient(x, y, x + w * 0.4, y + h);
  g.addColorStop(0, b); g.addColorStop(0.55, a); g.addColorStop(1, a);
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
}

export function wallTextures(size = 1024) {
  const mk = () => { const cv = document.createElement('canvas'); cv.width = cv.height = size; const c = cv.getContext('2d'); c.scale(size / 1024, size / 1024); return [cv, c]; };
  const [cm, c] = mk();
  const [ce, e] = mk();
  e.fillStyle = '#000'; e.fillRect(0, 0, 1024, 1024);
  const rng = mulberry32(11);
  const lit = (x, y, w, h, p = 0.4) => {
    if (rng() > p) return;
    e.fillStyle = rng() < 0.8 ? '#ffd58a' : '#cfe3ff';
    e.fillRect(x, y, w, h);
  };
  const floorLine = (x, y) => { c.fillStyle = 'rgba(0,0,0,0.13)'; c.fillRect(x, y + 124, 128, 4); };

  for (let b = 0; b < 8; b++) {
    const x = b * 128;
    let y = 0;
    // 0 타일
    c.fillStyle = '#ece8e0'; c.fillRect(x, y, 128, 128);
    c.fillStyle = 'rgba(0,0,0,0.055)';
    for (let i = 0; i < 128; i += 16) { c.fillRect(x + i, y, 1, 128); c.fillRect(x, y + i, 128, 1); }
    c.fillStyle = '#8b9197'; c.fillRect(x + 18, y + 22, 92, 70);
    glassFill(c, x + 22, y + 26, 84, 62);
    c.fillStyle = '#8b9197'; c.fillRect(x + 63, y + 26, 3, 62);
    c.fillStyle = '#cfcac0'; c.fillRect(x + 14, y + 92, 100, 5);
    if (rng() < 0.35) { c.fillStyle = '#dcdcd8'; c.fillRect(x + 80, y + 100, 32, 20); c.fillStyle = 'rgba(0,0,0,0.18)'; for (let i = 0; i < 5; i++) c.fillRect(x + 83, y + 103 + i * 3.5, 26, 1); }
    lit(x + 22, y + 26, 84, 62);
    floorLine(x, y);

    // 1 미장
    y = 128;
    c.fillStyle = '#f1eee7'; c.fillRect(x, y, 128, 128);
    c.fillStyle = 'rgba(90,80,60,0.05)';
    for (let i = 0; i < 4; i++) c.fillRect(x + rng() * 120, y, 2 + rng() * 5, 128);
    for (const wx of [18, 72]) {
      c.fillStyle = '#f9f8f4'; c.fillRect(x + wx - 3, y + 25, 44, 68);
      glassFill(c, x + wx, y + 28, 38, 62, '#3d5163', '#6f8799');
      c.fillStyle = '#f9f8f4'; c.fillRect(x + wx, y + 56, 38, 3);
      c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(x + wx - 3, y + 93, 44, 3);
      lit(x + wx, y + 28, 38, 62, 0.35);
    }
    floorLine(x, y);

    // 2 붉은 벽돌
    y = 256;
    bricks(c, x, y, 128, 128, '#9a4f3b', rng);
    c.fillStyle = '#d8cfc0'; c.fillRect(x + 26, y + 18, 76, 7);
    c.fillStyle = '#e6e1d8'; c.fillRect(x + 30, y + 25, 68, 66);
    glassFill(c, x + 34, y + 29, 60, 58, '#34475a', '#62798c');
    c.fillStyle = '#e6e1d8'; c.fillRect(x + 62, y + 29, 3, 58);
    c.fillStyle = '#c9c0b0'; c.fillRect(x + 26, y + 91, 76, 5);
    lit(x + 34, y + 29, 60, 58);

    // 3 벽돌 + 아치 창
    y = 384;
    bricks(c, x, y, 128, 128, '#96503d', rng);
    const ax = x + 64, aw = 24;
    const arch = (ctx, grow) => { ctx.beginPath(); ctx.moveTo(ax - aw - grow, y + 100 + grow * 0.5); ctx.lineTo(ax - aw - grow, y + 46); ctx.arc(ax, y + 46, aw + grow, Math.PI, 0); ctx.lineTo(ax + aw + grow, y + 100 + grow * 0.5); ctx.closePath(); };
    c.fillStyle = '#6c3324'; arch(c, 6); c.fill();
    c.fillStyle = '#33261f'; arch(c, 1); c.fill();
    c.save(); arch(c, -3); c.clip(); glassFill(c, ax - aw, y + 20, aw * 2, 82, '#2f3f4e', '#5d7285');
    c.fillStyle = 'rgba(245,240,225,0.75)'; c.fillRect(ax - aw, y + 20, 12, 82); c.fillRect(ax + aw - 12, y + 20, 12, 82); c.restore();
    c.fillStyle = '#33261f'; c.fillRect(ax - 1.5, y + 24, 3, 76);
    if (rng() < 0.4) { e.fillStyle = '#ffd58a'; arch(e, -3); e.fill(); }

    // 4 푸른 유리
    y = 512;
    c.fillStyle = '#2f4254'; c.fillRect(x, y, 128, 128);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const px = x + i * 64 + 2, py = y + j * 64 + 2, s = rng();
      const g = c.createLinearGradient(px, py, px + 60, py + 60);
      g.addColorStop(0, s < 0.5 ? '#8fb6d4' : '#7ba6c8'); g.addColorStop(1, s < 0.5 ? '#4f7fa6' : '#5b8db3');
      c.fillStyle = g; c.fillRect(px, py, 60, 60);
      c.fillStyle = 'rgba(255,255,255,0.10)'; c.beginPath(); c.moveTo(px, py + 40); c.lineTo(px + 40, py); c.lineTo(px + 60, py); c.lineTo(px, py + 60); c.fill();
      if (rng() < 0.18) { e.fillStyle = '#5a5236'; e.fillRect(px, py, 60, 60); }
    }

    // 5 검은 유리
    y = 640;
    c.fillStyle = '#14171b'; c.fillRect(x, y, 128, 128);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const px = x + i * 64 + 2, py = y + j * 64 + 2;
      const g = c.createLinearGradient(px, py, px + 60, py + 60);
      g.addColorStop(0, '#46525d'); g.addColorStop(0.5, '#262d34'); g.addColorStop(1, '#1d2329');
      c.fillStyle = g; c.fillRect(px, py, 60, 60);
      if (rng() < 0.22) { e.fillStyle = '#6a5c38'; e.fillRect(px, py, 60, 60); }
    }

    // 6 콘크리트 + 띠창(블라인드)
    y = 768;
    c.fillStyle = '#d2d2ce'; c.fillRect(x, y, 128, 128);
    c.fillStyle = 'rgba(0,0,0,0.07)'; c.fillRect(x, y, 2, 128); c.fillRect(x, y + 108, 128, 2);
    c.fillStyle = '#6d747b'; c.fillRect(x + 6, y + 26, 116, 68);
    glassFill(c, x + 9, y + 29, 110, 62, '#4b5863', '#77858f');
    c.fillStyle = 'rgba(245,245,240,0.62)';
    const drop = 20 + rng() * 40;
    for (let i = 0; i < drop; i += 4) c.fillRect(x + 9, y + 29 + i, 110, 2.4);
    c.fillStyle = '#6d747b'; c.fillRect(x + 62, y + 29, 3, 62);
    lit(x + 9, y + 29, 110, 62, 0.3);

    // 7 민벽
    y = 896;
    c.fillStyle = '#ffffff'; c.fillRect(x, y, 128, 128);
    c.fillStyle = 'rgba(0,0,0,0.035)';
    for (let i = 0; i < 3; i++) c.fillRect(x + rng() * 120, y, 3 + rng() * 9, 128);
  }
  return { map: finish(cm, { repeatS: true }), emissive: finish(ce, { repeatS: true }) };
}

// ---------------------------------------------------------------- 가게 그림 모음(아틀라스)
export class Atlas {
  constructor(size = 2048) {
    this.S = size;
    this.k = size / 2048;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = size;
    this.ctx = this.canvas.getContext('2d');
    this.ctx.fillStyle = '#808080';
    this.ctx.fillRect(0, 0, size, size);
    this.x = 2; this.y = 2; this.rowH = 0;
    this.full = false;
  }

  /** 2048 기준 픽셀 크기로 자리를 잡고, unitsW x unitsH 좌표계로 fn이 그림을 그린다 */
  add(w, h, unitsW, unitsH, fn) {
    const pw = Math.ceil(w * this.k), ph = Math.ceil(h * this.k), S = this.S;
    if (this.x + pw + 2 > S) { this.x = 2; this.y += this.rowH + 4; this.rowH = 0; }
    if (this.y + ph + 2 > S) {
      if (!this.full) console.warn('가게 그림 모음이 가득 찼습니다');
      this.full = true;
      return this.last;
    }
    const r = { x: this.x, y: this.y, w: pw, h: ph };
    this.x += pw + 4;
    this.rowH = Math.max(this.rowH, ph);
    const c = this.ctx;
    c.save();
    c.beginPath(); c.rect(r.x - 1, r.y - 1, r.w + 2, r.h + 2); c.clip();
    c.translate(r.x, r.y);
    c.scale(r.w / unitsW, r.h / unitsH);
    fn(c, unitsW, unitsH);
    c.restore();
    r.u0 = (r.x + 0.5) / S; r.u1 = (r.x + r.w - 0.5) / S;
    r.v1 = 1 - (r.y + 0.5) / S; r.v0 = 1 - (r.y + r.h - 0.5) / S;
    this.last = r;
    return r;
  }

  texture() { return finish(this.canvas); }
}

const SHIRT = ['#e2574c', '#f2b134', '#3d8bd4', '#3aa876', '#f4f1ea', '#2b2f3a', '#e58fb1', '#8c6fd0', '#d9c7a3', '#5a7a9a'];
const pick = (rng, a) => a[Math.floor(rng() * a.length)];

function interior(c, x, y, w, h, goods, rng) {
  c.save();
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  const g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#2b3238'); g.addColorStop(0.25, '#8f897c'); g.addColorStop(1, '#6f695d');
  c.fillStyle = g; c.fillRect(x, y, w, h);
  c.fillStyle = 'rgba(255,240,200,0.22)';
  for (let lx = x + 30; lx < x + w; lx += 70) { c.beginPath(); c.arc(lx, y + 14, 9, 0, 6.3); c.fill(); }

  const shelves = (rows, item) => {
    for (let r = 0; r < rows; r++) {
      const sy = y + 46 + r * ((h - 70) / rows);
      c.fillStyle = 'rgba(40,30,20,0.55)'; c.fillRect(x, sy + 26, w, 4);
      for (let ix = x + 12; ix < x + w - 14; ix += item.step) item.draw(ix + rng() * 4, sy + 26);
    }
  };

  if (goods === 'clothes') {
    c.fillStyle = '#d9d4c8'; c.fillRect(x, y + 44, w, 3);
    for (let ix = x + 10; ix < x + w - 20; ix += 24) {
      c.fillStyle = pick(rng, SHIRT);
      const hh = 56 + rng() * 34;
      c.beginPath(); c.moveTo(ix + 3, y + 48); c.lineTo(ix + 19, y + 48); c.lineTo(ix + 22, y + 48 + hh); c.lineTo(ix, y + 48 + hh); c.closePath(); c.fill();
    }
    for (let m = 0; m < Math.max(1, Math.floor(w / 260)); m++) {
      const mx = x + 50 + rng() * (w - 100), by = y + h;
      c.fillStyle = '#e9e2d6'; c.beginPath(); c.arc(mx, by - 150, 11, 0, 6.3); c.fill();
      c.fillStyle = pick(rng, SHIRT); c.fillRect(mx - 20, by - 138, 40, 62);
      c.fillStyle = pick(rng, ['#2b2f3a', '#5a6a85', '#d9c7a3']); c.fillRect(mx - 16, by - 76, 32, 76);
    }
  } else if (goods === 'shoes') {
    shelves(4, { step: 26, draw: (ix, sy) => { c.fillStyle = pick(rng, ['#f4f1ea', '#22252b', '#d3262b', '#2f6fb5', '#f2b134']); c.beginPath(); c.roundRect(ix, sy - 11, 20, 10, 4); c.fill(); c.fillStyle = 'rgba(255,255,255,0.7)'; c.fillRect(ix, sy - 3, 20, 2); } });
  } else if (goods === 'bakery') {
    shelves(3, { step: 30, draw: (ix, sy) => { c.fillStyle = pick(rng, ['#c98d4b', '#e2b673', '#a9703a', '#f0d39a']); c.beginPath(); c.ellipse(ix + 11, sy - 8, 12, 8, 0, 0, 6.3); c.fill(); } });
  } else if (goods === 'cafe') {
    c.fillStyle = '#26211d'; c.fillRect(x + 12, y + 30, Math.min(150, w * 0.4), 60);
    c.fillStyle = 'rgba(255,255,255,0.7)'; for (let i = 0; i < 5; i++) c.fillRect(x + 22, y + 40 + i * 10, 60 + rng() * 60, 2.5);
    for (let lx = x + w * 0.5; lx < x + w - 20; lx += 60) { c.fillStyle = '#1b1b1b'; c.fillRect(lx, y, 2, 46); c.fillStyle = '#ffd98a'; c.beginPath(); c.arc(lx + 1, y + 52, 10, 0, 6.3); c.fill(); }
    c.fillStyle = '#6b4a30'; c.fillRect(x, y + h - 78, w, 78);
    c.fillStyle = '#f4f1ea'; for (let ix = x + 30; ix < x + w - 20; ix += 54) c.fillRect(ix, y + h - 92, 12, 14);
  } else if (goods === 'food' || goods === 'bar') {
    c.fillStyle = 'rgba(255,190,110,0.25)'; c.fillRect(x, y, w, h);
    for (let ix = x + 20; ix < x + w - 60; ix += 110) { c.fillStyle = '#6b4a30'; c.fillRect(ix, y + h - 70, 70, 8); c.fillRect(ix + 8, y + h - 62, 6, 62); c.fillRect(ix + 56, y + h - 62, 6, 62); }
    if (goods === 'bar') shelves(1, { step: 16, draw: (ix, sy) => { c.fillStyle = pick(rng, ['#3aa876', '#7a4a2a', '#f2b134', '#d9d9d9']); c.fillRect(ix, sy - 30, 9, 30); } });
    for (let i = 0; i < Math.max(1, Math.floor(w / 220)); i++) {
      const px = x + 16 + rng() * (w - 110);
      c.fillStyle = pick(rng, ['#f6e7b0', '#ffffff', '#ffd9c0']); c.fillRect(px, y + 40, 78, 104);
      c.fillStyle = pick(rng, ['#d3262b', '#e8792c']); c.fillRect(px + 8, y + 48, 62, 40);
      c.fillStyle = '#333'; for (let l = 0; l < 4; l++) c.fillRect(px + 8, y + 98 + l * 10, 40 + rng() * 22, 3);
    }
  } else if (goods === 'phone' || goods === 'goods') {
    shelves(5, { step: 15, draw: (ix, sy) => { c.fillStyle = pick(rng, SHIRT); c.beginPath(); c.roundRect(ix, sy - 22, 10, 20, 2); c.fill(); } });
  } else if (goods === 'glasses') {
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(x, y, w, h);
    shelves(4, { step: 34, draw: (ix, sy) => { c.strokeStyle = pick(rng, ['#222', '#7a4a2a', '#b08a3c']); c.lineWidth = 2.5; c.beginPath(); c.arc(ix + 7, sy - 8, 6, 0, 6.3); c.stroke(); c.beginPath(); c.arc(ix + 21, sy - 8, 6, 0, 6.3); c.stroke(); } });
  } else if (goods === 'cosmetics') {
    c.fillStyle = 'rgba(210,235,205,0.55)'; c.fillRect(x, y, w, h);
    shelves(4, { step: 13, draw: (ix, sy) => { c.fillStyle = pick(rng, ['#3f8a55', '#ffffff', '#b9dcae', '#f2e3b4']); c.fillRect(ix, sy - 16 - rng() * 8, 8, 24); } });
  } else if (goods === 'art') {
    c.fillStyle = 'rgba(250,250,245,0.8)'; c.fillRect(x, y, w, h);
    for (let ix = x + 30; ix < x + w - 110; ix += 150) {
      c.fillStyle = '#2a2a2a'; c.fillRect(ix, y + 50, 100, 120);
      c.fillStyle = pick(rng, SHIRT); c.fillRect(ix + 8, y + 58, 84, 104);
      c.fillStyle = pick(rng, SHIRT); c.beginPath(); c.arc(ix + 40 + rng() * 20, y + 100 + rng() * 20, 24, 0, 6.3); c.fill();
    }
  } else if (goods === 'hair') {
    c.fillStyle = 'rgba(255,245,235,0.45)'; c.fillRect(x, y, w, h);
    for (let ix = x + 30; ix < x + w - 60; ix += 120) { c.fillStyle = '#cfe0e8'; c.beginPath(); c.roundRect(ix, y + 50, 56, 80, 8); c.fill(); c.fillStyle = '#3a3a3a'; c.fillRect(ix + 6, y + h - 80, 44, 50); }
  } else if (goods === 'flower') {
    for (let ix = x + 10; ix < x + w - 10; ix += 22) { const fy = y + h - 30 - rng() * 110; c.fillStyle = '#3f8a55'; c.fillRect(ix + 8, fy, 3, y + h - fy); c.fillStyle = pick(rng, ['#e2574c', '#f2b134', '#e58fb1', '#ffffff', '#9a6fd0']); c.beginPath(); c.arc(ix + 9, fy, 9, 0, 6.3); c.fill(); }
  } else {
    shelves(3, { step: 30, draw: (ix, sy) => { c.fillStyle = pick(rng, SHIRT); c.fillRect(ix, sy - 22, 22, 22); } });
  }
  // 유리 비침
  const r = c.createLinearGradient(x, y, x + w * 0.5, y + h);
  r.addColorStop(0, 'rgba(255,255,255,0.20)'); r.addColorStop(0.35, 'rgba(255,255,255,0.03)'); r.addColorStop(1, 'rgba(20,30,40,0.18)');
  c.fillStyle = r; c.fillRect(x, y, w, h);
  c.restore();
}

function drawSign(c, x, y, w, h, s) {
  c.fillStyle = s.bg; c.fillRect(x, y, w, h);
  const sh = c.createLinearGradient(0, y, 0, y + h);
  sh.addColorStop(0, 'rgba(255,255,255,0.10)'); sh.addColorStop(1, 'rgba(0,0,0,0.12)');
  c.fillStyle = sh; c.fillRect(x, y, w, h);
  if (s.frame) {
    c.strokeStyle = s.frame; c.lineWidth = 7; c.strokeRect(x + 4, y + 4, w - 8, h - 8);
    c.lineWidth = 3; for (let ix = x + 40; ix < x + w - 20; ix += 44) { c.beginPath(); c.moveTo(ix, y + 4); c.lineTo(ix, y + h - 4); c.stroke(); }
  }
  if (s.edge) { c.fillStyle = s.edge; c.fillRect(x, y, w, 7); c.fillRect(x, y + h - 7, w, 7); }
  if (s.plate) { c.fillStyle = s.plate; c.beginPath(); c.ellipse(x + w / 2, y + h / 2 - 2, h * 0.62, h * 0.44, -0.12, 0, 6.3); c.fill(); }
  const hasSub = !!s.sub;
  const px = h * (hasSub ? 0.5 : 0.62);
  const cy = y + h * (hasSub ? 0.42 : 0.53);
  const used = fitText(c, s.text, x + w / 2, cy, w - 36, px, s.font, s.fg, s.outline);
  if (s.mark) {
    c.font = (FONT[s.font] || FONT.sans)(used);
    const tw = Math.min(w - 36, c.measureText(s.text).width);
    c.fillStyle = s.mark; c.beginPath(); c.arc(x + w / 2 - tw / 2 - used * 0.45, cy, used * 0.36, 0, 6.3); c.fill();
  }
  if (hasSub) fitText(c, s.sub, x + w / 2, y + h * 0.82, w - 40, h * 0.2, 'sans', s.fg);
}

/** 1층 가게 정면. 단위: cm. 너비 W, 높이 360 */
export function drawFront(c, W, f, rng) {
  const H = 360;
  c.fillStyle = f.base; c.fillRect(0, 0, W, H);
  const gx = 20, gy = 116, gw = W - 40, gh = 226;
  interior(c, gx, gy, gw, gh, f.goods, rng);
  // 문
  const dw = 96, dx = W > 520 ? W / 2 - dw / 2 : (rng() < 0.5 ? gx + 14 : gx + gw - dw - 14);
  c.fillStyle = 'rgba(15,18,22,0.55)'; c.fillRect(dx, gy + 8, dw, gh - 8);
  c.strokeStyle = '#1a1c20'; c.lineWidth = 6; c.strokeRect(dx, gy + 8, dw, gh - 8);
  c.fillStyle = '#d9d9d9'; c.fillRect(dx + dw - 18, gy + 110, 5, 46);
  // 창틀
  c.strokeStyle = 'rgba(20,22,26,0.9)'; c.lineWidth = 7; c.strokeRect(gx, gy, gw, gh);
  c.lineWidth = 4;
  for (let mx = gx + 150; mx < gx + gw - 60; mx += 150) { if (Math.abs(mx - dx - dw / 2) < dw) continue; c.beginPath(); c.moveTo(mx, gy); c.lineTo(mx, gy + gh); c.stroke(); }
  if (f.sale) {
    for (const sx of [gx + 24, gx + gw - 130]) { c.fillStyle = '#d3262b'; c.fillRect(sx, gy + 120, 106, 64); fitText(c, 'SALE', sx + 53, gy + 153, 92, 40, 'sans', '#fff'); }
  }
  drawSign(c, 5, 6, W - 10, 94, f.sign);
  if (f.awning) {
    c.fillStyle = f.awning; c.fillRect(0, 100, W, 18);
    c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(0, 114, W, 4);
  }
  c.fillStyle = 'rgba(0,0,0,0.38)'; c.fillRect(0, H - 16, W, 16);
}

/** 가게가 아닌 뒷골목 건물의 1층 */
export function drawPlainFront(c, W, kind, rng) {
  const H = 360;
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H);
  c.fillStyle = 'rgba(0,0,0,0.10)'; c.fillRect(0, 0, W, 6);
  if (kind % 3 === 0) {            // 셔터
    c.fillStyle = '#9aa0a6'; c.fillRect(40, 70, W - 80, 290);
    c.fillStyle = 'rgba(0,0,0,0.16)'; for (let y = 76; y < 360; y += 12) c.fillRect(40, y, W - 80, 3);
  } else {
    const dx = kind % 2 ? 60 : W - 170;
    c.fillStyle = kind % 3 === 1 ? '#5b4a3c' : '#3f5a66'; c.fillRect(dx, 130, 104, 230);
    c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(dx + 12, 146, 80, 70);
    c.fillStyle = '#d0c9bd'; c.fillRect(dx + 86, 250, 6, 22);
    const wx = kind % 2 ? W - 260 : 60;
    c.fillStyle = '#8b9197'; c.fillRect(wx, 120, 190, 120);
    glassFill(c, wx + 6, 126, 178, 108);
    c.strokeStyle = '#70767c'; c.lineWidth = 3; for (let i = 1; i < 6; i++) { c.beginPath(); c.moveTo(wx + i * 31, 120); c.lineTo(wx + i * 31, 240); c.stroke(); }
    c.fillStyle = '#b9bdc0'; c.fillRect(W / 2 - 14, 40, 28, 300 * 0 + 6);
  }
  c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(0, H - 20, W, 20);
  c.fillStyle = 'rgba(60,50,40,0.06)'; for (let i = 0; i < 5; i++) c.fillRect(rng() * W, 0, 6 + rng() * 14, H);
}

export function drawVSign(c, W, H, s) {
  c.fillStyle = s.bg; c.fillRect(0, 0, W, H);
  c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 3; c.strokeRect(2, 2, W - 4, H - 4);
  const chars = [...s.text];
  const px = Math.min(W * 0.72, (H - 16) / chars.length * 0.9);
  const step = (H - 16) / chars.length;
  chars.forEach((ch, i) => fitText(c, ch, W / 2, 8 + step * (i + 0.5), W - 10, px, 'sans', s.fg));
}

export function drawHSign(c, W, H, s) {
  c.fillStyle = s.bg; c.fillRect(0, 0, W, H);
  c.strokeStyle = 'rgba(255,255,255,0.3)'; c.lineWidth = 3; c.strokeRect(2, 2, W - 4, H - 4);
  fitText(c, s.text, W / 2, H / 2 + 1, W - 20, H * 0.6, 'sans', s.fg);
}

export function drawBillboard(c, W, H, kind, rng) {
  if (kind === 'green') {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#dfe9d2'); g.addColorStop(0.5, '#6f9a63'); g.addColorStop(1, '#2f5a36');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) { const x = rng() * W, w = 3 + rng() * 9; c.fillStyle = `rgba(40,60,35,${0.35 + rng() * 0.4})`; c.fillRect(x, 0, w, H); }
    c.fillStyle = 'rgba(255,255,230,0.16)'; for (let i = 0; i < 5; i++) { const x = rng() * W; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 40, 0); c.lineTo(x - 40, H); c.lineTo(x - 90, H); c.fill(); }
  } else {
    const g = c.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#1b2a5c'); g.addColorStop(0.6, '#5a2a6a'); g.addColorStop(1, '#a8382e');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = '#d3262b'; c.beginPath(); c.arc(W * 0.14, H * 0.42, H * 0.3, 0, 6.3); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(W * 0.14 - H * 0.24, H * 0.42, H * 0.3, -0.9, 0.9); c.stroke(); c.beginPath(); c.arc(W * 0.14 + H * 0.24, H * 0.42, H * 0.3, Math.PI - 0.9, Math.PI + 0.9); c.stroke();
    fitText(c, '실내 야구 / 사격 / 놀이', W * 0.62, H * 0.38, W * 0.66, H * 0.3, 'sans', '#ffe94d', '#1b1b1b');
    fitText(c, '체감형 스포츠 놀이공간', W * 0.62, H * 0.74, W * 0.6, H * 0.17, 'sans', '#ffffff');
  }
}

export function drawStall(c, W, H, kind, rng) {
  if (kind === 'shoes') {
    c.fillStyle = '#d3262b'; c.fillRect(0, 0, W, H);
    fitText(c, 'SALE', W / 2, H / 2, W - 16, H * 0.6, 'sans', '#fff');
  } else {
    c.fillStyle = '#3a3d44'; c.fillRect(0, 0, W, H);
    for (let x = 2; x < W; x += 9) { c.fillStyle = pick(rng, SHIRT); c.fillRect(x, 4 + rng() * 6, 8, H - 12 - rng() * 14); }
  }
}

/** 일반 건물용 가게 종류 (지어낸 상호가 아니라 업종 이름만 쓴다) */
export const GENERIC = [
  ['카페', '#3a2c22', '#f3e6c8', 'cafe', '#5a4636'], ['분식', '#e8452c', '#ffffff', 'food', '#e6e2da'],
  ['미용실', '#f6f4f1', '#d6336c', 'hair', '#efe9e4'], ['약국', '#ffffff', '#1f8a4c', 'cosmetics', '#e9efe8'],
  ['옷가게', '#1c1d21', '#f2f2f2', 'clothes', '#2a2c30'], ['식당', '#7a2f22', '#fff3c4', 'food', '#d9d2c2'],
  ['부동산', '#2f6fb5', '#ffffff', 'goods', '#dfe3e8'], ['편의점', '#ffffff', '#1f8a4c', 'goods', '#e9e9e6'],
  ['노래방', '#3a1d5c', '#ffd21f', 'bar', '#2a2433'], ['치킨 · 호프', '#f2b134', '#5a1d10', 'bar', '#6a4a30'],
  ['꽃집', '#f4f1ea', '#3f8a55', 'flower', '#e9efe4'], ['안경', '#f4f4f2', '#1d5fa8', 'glasses', '#e4e7ea'],
  ['세탁소', '#e9f2f8', '#2f6fb5', 'clothes', '#dfe6ea'], ['철물점', '#f2b134', '#22252b', 'goods', '#cfc8b8'],
  ['사진관', '#22252b', '#f2f2f2', 'art', '#3a3d44'], ['떡집', '#f6e7b0', '#7a2f22', 'bakery', '#e6dcc0'],
  ['빵집', '#6b4a30', '#f6e7b0', 'bakery', '#7a5a3c'], ['국밥', '#2a1e17', '#f5efe2', 'food', '#3b2c22'],
  ['화장품', '#ffffff', '#e0558f', 'cosmetics', '#f4ecef'], ['신발', '#d3262b', '#ffffff', 'shoes', '#e6e2da'],
  ['휴대폰', '#ef4f93', '#ffffff', 'phone', '#2b2d33'], ['커피', '#1f3550', '#f6ecd2', 'cafe', '#24405c'],
  ['공방', '#8a6442', '#fff3c4', 'art', '#a5825c'], ['갤러리', '#262b31', '#e9e9e9', 'art', '#3a4046'],
];
export const VSIGNS = [
  ['노래방', '#3a1d5c', '#ffd21f'], ['PC', '#1d5fa8', '#ffffff'], ['당구', '#1f8a4c', '#ffffff'], ['치과', '#ffffff', '#1d5fa8'],
  ['학원', '#f2b134', '#22252b'], ['호프', '#d3262b', '#ffe94d'], ['커피', '#3a2c22', '#f3e6c8'], ['한의원', '#f4f1ea', '#7a2f22'],
  ['약', '#ffffff', '#1f8a4c'], ['식당', '#7a2f22', '#fff3c4'], ['헤어', '#f6f4f1', '#d6336c'], ['부동산', '#2f6fb5', '#ffffff'],
];
