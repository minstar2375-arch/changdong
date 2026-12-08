import * as THREE from 'three';
import { mulberry32, nearestOnSegment, pointInPoly } from './util.js';
import { Atlas, GENERIC, VSIGNS, WALL, WALL_SPAN, drawBillboard, drawFront, drawHSign, drawPlainFront, drawStall, drawVSign, wallTextures, wallV } from './textures.js';

const FLOOR = 3.2;          // 한 층 높이(m)
const BAY = 3.2;            // 창 한 칸 너비(m)
const FRONT_H = 3.6;        // 1층 가게 정면 높이(m)
const CHUNK = 96;           // 건물을 이 크기(m)의 구획으로 묶어, 안 보이는 구획은 그리지 않는다

const WALL_COLORS = [0xe8dfd0, 0xd9c7ae, 0xc9d3d6, 0xe3cfc4, 0xbfc8b8, 0xd6d0e0, 0xcfb9a0, 0xe6e2da];
const GENERIC_STYLE = [WALL.tile, WALL.tile, WALL.stucco, WALL.stucco, WALL.brick, WALL.concrete, WALL.tile, WALL.brick];
// 실제 건물 외벽 재질 → [외벽 줄, 기본 색]
const REAL_WALL = {
  glassBlue: [WALL.glassBlue, '#ffffff'], glassDark: [WALL.glassDark, '#ffffff'],
  woodDark: [WALL.blank, '#5a4334'], wood: [WALL.blank, '#8a6442'],
  stucco: [WALL.stucco, '#f1efea'], stone: [WALL.tile, '#b9b9b6'], tile: [WALL.tile, '#ddd6c8'], classic: [WALL.stucco, '#d9c9a8'],
  brick: [WALL.brick, '#ffffff'], brickArch: [WALL.brickArch, '#ffffff'], brickDark: [WALL.brick, '#8f8a86'], roofTile: [WALL.brick, '#ffffff'],
  billboardGreen: [WALL.blank, '#8d958c'], billboardSports: [WALL.blank, '#c9c5bd'],
  blinds: [WALL.concrete, '#f2f2f0'], concrete: [WALL.concrete, '#b8b8b6'],
};

/** 위치·법선·UV·색을 모아 하나의 메시로 만든다 */
class GeoBuilder {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; this.n = 0; }

  /** 사각형. 꼭짓점 a→b→c→d 순서(둘레), 바깥 법선 nrm. 감는 방향은 자동으로 맞춘다 */
  quad(a, b, c, d, nrm, uvs, color) {
    const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
    const e2x = d[0] - a[0], e2y = d[1] - a[1], e2z = d[2] - a[2];
    const cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x;
    const flip = cx * nrm[0] + cy * nrm[1] + cz * nrm[2] < 0;
    const vs = [a, b, c, d];
    for (let i = 0; i < 4; i++) {
      this.pos.push(vs[i][0], vs[i][1], vs[i][2]);
      this.nor.push(nrm[0], nrm[1], nrm[2]);
      this.uv.push(uvs ? uvs[i][0] : 0, uvs ? uvs[i][1] : 0);
      this.col.push(color.r, color.g, color.b);
    }
    const n = this.n;
    if (flip) this.idx.push(n, n + 2, n + 1, n, n + 3, n + 2);
    else this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    this.n += 4;
  }

  /** 위를 보는 삼각형 */
  triUp(a, b, c, y, color, uvScale = 0) {
    const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const vs = cross > 0 ? [a, c, b] : [a, b, c];
    for (const v of vs) {
      this.pos.push(v[0], y, v[1]);
      this.nor.push(0, 1, 0);
      this.uv.push(v[0] * uvScale, v[1] * uvScale);
      this.col.push(color.r, color.g, color.b);
    }
    this.idx.push(this.n, this.n + 1, this.n + 2);
    this.n += 3;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

function canvasTexture(size, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function pavingTexture() {
  const rng = mulberry32(31);
  const grey = ['#a9a7a2', '#b3b1ab', '#9f9d98', '#aeaca6', '#a4a29c'];
  return canvasTexture(256, (ctx, s) => {
    const n = 16, cs = s / n;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        ctx.fillStyle = grey[Math.floor(rng() * grey.length)];
        ctx.fillRect(c * cs, r * cs, cs, cs);
        ctx.strokeStyle = 'rgba(40,40,40,0.28)';
        ctx.lineWidth = 1;
        ctx.strokeRect(c * cs + 0.5, r * cs + 0.5, cs - 1, cs - 1);
      }
    }
    // 군데군데 놓인 붉은색·검은색 무늬 블록
    for (const [c0, r0] of [[2, 3], [10, 1], [6, 9], [13, 12]]) {
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        ctx.fillStyle = (i + j) % 2 ? '#8c3b33' : '#3b3b3d';
        ctx.fillRect((c0 + i) * cs + 1, (r0 + j) * cs + 1, cs - 2, cs - 2);
      }
    }
  });
}

function glowTexture() {
  return canvasTexture(64, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,225,170,1)');
    g.addColorStop(0.3, 'rgba(255,200,120,0.45)');
    g.addColorStop(1, 'rgba(255,190,100,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }, { repeat: false });
}

function labelSprite(text, { big = false, color = '#ffffff', bg = 'rgba(20,26,42,0.82)' } = {}) {
  const font = `700 ${big ? 54 : 44}px -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif`;
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = font;
  const tw = Math.ceil(probe.measureText(text).width);
  const padX = 30, h = big ? 96 : 80;
  const c = document.createElement('canvas');
  c.width = tw + padX * 2;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  const r = h / 2;
  ctx.beginPath();
  ctx.moveTo(r, 0); ctx.lineTo(c.width - r, 0);
  ctx.arc(c.width - r, r, r, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(r, h);
  ctx.arc(r, r, r, Math.PI / 2, -Math.PI / 2);
  ctx.fill();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(text, c.width / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
  const sp = new THREE.Sprite(mat);
  const worldH = big ? 2.3 : 1.7;
  sp.scale.set((c.width / h) * worldH, worldH, 1);
  return sp;
}

export function buildWorld(scene, data, { low = false } = {}) {
  const B = data.bounds;
  const root = new THREE.Group();
  scene.add(root);

  // ------------------------------------------------------------ 바닥
  const groundMat = new THREE.MeshLambertMaterial({ color: 0xbdb8ae });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), groundMat);
  ground.rotation.x = -Math.PI / 2;
  root.add(ground);

  // ------------------------------------------------------------ 도로
  const roadColor = (r) => {
    if (r.name === '동서북10길' || r.name === '문화의길') return new THREE.Color(0xa9a7a2);
    if (r.type === 'primary' || r.type === 'secondary') return new THREE.Color(0x44474d);
    if (r.name === '불종거리로') return new THREE.Color(0x55585e);
    return new THREE.Color(0x8f9193);
  };
  const alleyGeo = new GeoBuilder();
  const bigGeo = new GeoBuilder();
  for (const r of data.roads) {
    const big = r.half >= 6;
    const gb = big ? bigGeo : alleyGeo;
    const y = big ? 0.06 : (r.name === '동서북10길' || r.name === '문화의길') ? 0.045 : 0.03;   // 겹치는 길끼리 높이를 달리해 깜빡임을 막는다
    const col = roadColor(r);
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.01) continue;
      const nx = (-(bz - az) / L) * r.half, nz = ((bx - ax) / L) * r.half;
      const p0 = [ax + nx, az + nz], p1 = [bx + nx, bz + nz], p2 = [bx - nx, bz - nz], p3 = [ax - nx, az - nz];
      gb.triUp(p0, p1, p2, y, col);
      gb.triUp(p0, p2, p3, y, col);
    }
    for (const [px, pz] of r.pts) {           // 꺾이는 곳을 둥글게 메운다
      const seg = 12;
      for (let k = 0; k < seg; k++) {
        const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
        gb.triUp([px, pz], [px + Math.cos(a0) * r.half, pz + Math.sin(a0) * r.half],
          [px + Math.cos(a1) * r.half, pz + Math.sin(a1) * r.half], y, col);
      }
    }
  }
  const roadMat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const bigRoadMat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  root.add(new THREE.Mesh(alleyGeo.build(), roadMat));
  root.add(new THREE.Mesh(bigGeo.build(), bigRoadMat));

  // ------------------------------------------------------------ 상상길 바닥 블록
  const zones = data.zones;
  const sang = zones.find((z) => z.id === 'sangsang');
  const paveMat = new THREE.MeshLambertMaterial({ map: pavingTexture(), vertexColors: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  if (sang) {
    const contour = sang.poly.map((p) => new THREE.Vector2(p[0], p[1]));
    const faces = THREE.ShapeUtils.triangulateShape(contour, []);
    const gb = new GeoBuilder();
    const paveWhite = new THREE.Color(0xffffff);
    for (const f of faces) gb.triUp(sang.poly[f[0]], sang.poly[f[1]], sang.poly[f[2]], 0.09, paveWhite, 1 / 3.8);
    root.add(new THREE.Mesh(gb.build(), paveMat));
  }

  // ------------------------------------------------------------ 건물
  const wtex = wallTextures(low ? 512 : 1024);
  const wallMat = new THREE.MeshLambertMaterial({ map: wtex.map, vertexColors: true, emissive: 0xffffff, emissiveMap: wtex.emissive, emissiveIntensity: 0 });
  const atlas = new Atlas(low ? 1024 : 2048);
  const rng = mulberry32(99);
  const shops = data.shops || [];

  // 그림 그리기 (높이가 같은 것끼리 이어서 자리를 아낀다)
  const realFront = shops.map((sh) => atlas.add(504, 176, sh.w * 100, 360, (c, W) => drawFront(c, W, sh.front, rng)));
  const genFront = GENERIC.map(([text, bg, fg, goods, base]) => atlas.add(248, 96, 700, 360, (c, W) => drawFront(c, W, { base, goods, sign: { text, bg, fg } }, rng)));
  const plainFront = [0, 1, 2, 3, 4, 5].map((k) => atlas.add(248, 96, 700, 360, (c, W) => drawPlainFront(c, W, k, rng)));
  const upperSign = shops.map((sh) => (sh.upper ? atlas.add(248, 60, 496, 120, (c, W, H) => drawHSign(c, W, H, sh.upper)) : null));
  const stallTex = {
    shoes: atlas.add(124, 60, 124, 60, (c, W, H) => drawStall(c, W, H, 'shoes', rng)),
    clothes: atlas.add(124, 60, 124, 60, (c, W, H) => drawStall(c, W, H, 'clothes', rng)),
  };
  const genV = VSIGNS.map(([text, bg, fg]) => atlas.add(60, 200, 60, 200, (c, W, H) => drawVSign(c, W, H, { text, bg, fg })));
  const realV = shops.map((sh) => (sh.vsign ? atlas.add(60, 200, 60, 200, (c, W, H) => drawVSign(c, W, H, sh.vsign)) : null));
  const banner = shops.map((sh) => (sh.banner ? atlas.add(60, 160, 60, 160, (c, W, H) => drawVSign(c, W, H, sh.banner)) : null));
  const bill = {
    billboardGreen: atlas.add(400, 200, 400, 200, (c, W, H) => drawBillboard(c, W, H, 'green', rng)),
    billboardSports: atlas.add(400, 200, 400, 200, (c, W, H) => drawBillboard(c, W, H, 'sports', rng)),
  };
  const shopTex = atlas.texture();
  const shopMat = new THREE.MeshLambertMaterial({ map: shopTex, vertexColors: true, emissive: 0xffffff, emissiveMap: shopTex, emissiveIntensity: 0 });

  const chunks = new Map();
  const chunkOf = (x, z) => {
    const k = Math.floor(x / CHUNK) * 1000 + Math.floor(z / CHUNK);
    let c = chunks.get(k);
    if (!c) { c = { walls: new GeoBuilder(), shops: new GeoBuilder() }; chunks.set(k, c); }
    return c;
  };

  const white = new THREE.Color(0xffffff);
  /** 세로로 선 사각 판. (cx, cz) 가운데, 법선 (nx, nz), 보는 사람 기준 왼쪽→오른쪽으로 u0→u1 */
  const panel = (gb, cx, cz, nx, nz, half, y0, y1, u0, u1, v0, v1, col) => {
    const rx = nz, rz = -nx;
    const ax = cx - rx * half, az = cz - rz * half, bx = cx + rx * half, bz = cz + rz * half;
    gb.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], [nx, 0, nz], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], col);
  };
  const panelR = (gb, cx, cz, nx, nz, half, y0, y1, r, col = white) => panel(gb, cx, cz, nx, nz, half, y0, y1, r.u0, r.u1, r.v0, r.v1, col);
  const [blankV0, blankV1] = wallV(WALL.blank);
  const fu = [0.02, (blankV0 + blankV1) / 2];
  const flatUV = [fu, fu, fu, fu];
  const AWNINGS = [0xcf2a2a, 0x2f6fb5, 0x2f7d4f, 0x3a3d44, 0xd9a520, 0x7a4a2a];

  const buildings = [];
  for (const row of data.buildings) {
    const [x, z, w, d, rot, h, fl, ci, si, face, shopIdx = -1, lively = 1] = row;
    const ux = Math.cos(rot), uz = Math.sin(rot), vx = -uz, vz = ux;
    buildings.push({ x, z, w, d, h, ux, uz, vx, vz, r: Math.hypot(w, d) / 2 });
    const ch = chunkOf(x, z), walls = ch.walls, sg = ch.shops;
    const hw = w / 2, hd = d / 2, out = -face;
    const fnx = vx * out, fnz = vz * out;                      // 길 쪽 면의 바깥 방향
    const C = (lx, lz) => [x + ux * lx + vx * lz, z + uz * lx + vz * lz];
    /** 정면에서 보는 사람 기준 왼쪽(-)·오른쪽(+) s, 벽에서 바깥으로 o만큼 떨어진 점 */
    const F = (s, o) => C(s * out, out * (hd + o));
    const F3 = (s, o, y) => { const p = F(s, o); return [p[0], y, p[1]]; };
    const sh = shopIdx >= 0 ? shops[shopIdx] : null;

    let style, tint;
    const shade = 0.88 + rng() * 0.2;
    if (sh) {
      const m = REAL_WALL[sh.wall] || REAL_WALL.tile;
      style = m[0];
      tint = new THREE.Color(sh.tint || m[1]);
    } else {
      style = GENERIC_STYLE[ci];
      if (fl >= 6) style = [WALL.glassBlue, WALL.concrete, WALL.tile][ci % 3];
      else if (fl >= 5 && ci === 5) style = WALL.glassDark;
      const paint = style === WALL.tile || style === WALL.stucco || style === WALL.concrete;
      tint = paint ? new THREE.Color(WALL_COLORS[ci]).multiplyScalar(shade) : new THREE.Color(0xffffff).multiplyScalar(Math.min(1, shade + 0.04));
    }
    const glassy = style === WALL.glassBlue || style === WALL.glassDark;
    const bricky = style === WALL.brick || style === WALL.brickArch;
    const sideCol = bricky ? new THREE.Color(0x9a5a48).multiply(tint) : glassy ? new THREE.Color(0x66737f) : tint.clone().multiplyScalar(0.93);
    const [v0, v1] = wallV(style);
    const top = fl * FLOOR;

    const floors = (cx, cz, nx, nz, half) => {
      const nb = Math.max(1, Math.round((half * 2) / BAY));
      const u0 = Math.floor(rng() * 8) / 8, u1 = u0 + nb / 8;
      for (let f = 0; f < fl; f++) panel(walls, cx, cz, nx, nz, half, f * FLOOR, (f + 1) * FLOOR, u0, u1, v0, v1, tint);
      panel(walls, cx, cz, nx, nz, half, top, h, u0, u1, blankV0, blankV1, sideCol);
    };
    const plainSide = (cx, cz, nx, nz, half) => {
      const u0 = rng();
      panel(walls, cx, cz, nx, nz, half, 0, h, u0, u0 + (half * 2) / WALL_SPAN, blankV0, blankV1, sideCol);
    };
    const side = glassy ? floors : plainSide;
    const pf = C(0, out * hd), pb = C(0, -out * hd), pl = C(-hw, 0), pr = C(hw, 0);
    floors(pf[0], pf[1], fnx, fnz, hw);
    side(pb[0], pb[1], -fnx, -fnz, hw);
    side(pl[0], pl[1], -ux, -uz, hd);
    side(pr[0], pr[1], ux, uz, hd);
    const c0 = C(-hw, -hd), c1 = C(hw, -hd), c2 = C(hw, hd), c3 = C(-hw, hd);
    walls.quad([c0[0], h, c0[1]], [c1[0], h, c1[1]], [c2[0], h, c2[1]], [c3[0], h, c3[1]], [0, 1, 0], flatUV, new THREE.Color(0x77756f).multiplyScalar(shade));

    // 1층 정면
    let rect, fcol = white, isShop = true;
    if (sh) rect = realFront[shopIdx];
    else if (lively && rng() < 0.82) rect = genFront[si % genFront.length];
    else { rect = plainFront[si % plainFront.length]; fcol = sideCol; isShop = false; }
    const ps = F(0, 0.07);
    panelR(sg, ps[0], ps[1], fnx, fnz, hw - 0.04, 0.02, FRONT_H, rect, fcol);

    const vsignAt = (s, r, y0 = 3.9, y1 = 6.7) => {
      const p = F(s, 0.55), nx1 = ux * out, nz1 = uz * out;
      panelR(sg, p[0], p[1], nx1, nz1, 0.42, y0, y1, r);
      panelR(sg, p[0], p[1], -nx1, -nz1, 0.42, y0, y1, r);
    };
    const awning = (hex) => {
      const col = new THREE.Color(hex), under = col.clone().multiplyScalar(0.6);
      const a = F3(-hw + 0.2, 0.1, 2.74), b = F3(hw - 0.2, 0.1, 2.74), c = F3(hw - 0.2, 1.0, 2.42), e = F3(-hw + 0.2, 1.0, 2.42);
      walls.quad(a, b, c, e, [fnx * 0.35, 0.94, fnz * 0.35], flatUV, col);
      walls.quad(a, b, c, e, [-fnx * 0.35, -0.94, -fnz * 0.35], flatUV, under);
      const p = F(0, 1.0);
      panel(walls, p[0], p[1], fnx, fnz, hw - 0.2, 2.24, 2.42, fu[0], fu[0], fu[1], fu[1], col);
    };
    const stall = (s, kind) => {
      const tall = kind === 'clothes';
      const bw = tall ? 0.95 : 0.85, bd = tall ? 0.28 : 0.42, y1 = tall ? 1.5 : 0.78, y0 = tall ? 0.25 : 0;
      const p = F(s, 0.75), r = stallTex[kind];
      panelR(sg, p[0] + fnx * bd, p[1] + fnz * bd, fnx, fnz, bw, y0, y1, r);
      panelR(sg, p[0] - fnx * bd, p[1] - fnz * bd, -fnx, -fnz, bw, y0, y1, r);
      panelR(sg, p[0] + ux * bw, p[1] + uz * bw, ux, uz, bd, y0, y1, r);
      panelR(sg, p[0] - ux * bw, p[1] - uz * bw, -ux, -uz, bd, y0, y1, r);
      const q = (sx, sz) => [p[0] + ux * bw * sx + fnx * bd * sz, y1, p[1] + uz * bw * sx + fnz * bd * sz];
      walls.quad(q(-1, -1), q(1, -1), q(1, 1), q(-1, 1), [0, 1, 0], flatUV, new THREE.Color(tall ? 0x2a2c30 : 0xf1efe9));
      buildings.push({ x: p[0], z: p[1], w: bw * 2, d: bd * 2, h: y1, ux, uz, vx, vz, r: Math.hypot(bw, bd) });
    };

    if (sh) {
      if (sh.front.awning) awning(sh.front.awning);
      if (upperSign[shopIdx] && fl >= 2) {
        const half = Math.min(hw - 0.5, 3.1), p = F(0, 0.12);
        panelR(sg, p[0], p[1], fnx, fnz, half, 4.0, 4.0 + half * 2 * (120 / 496), upperSign[shopIdx]);
      }
      if (banner[shopIdx]) { const p = F(-hw * 0.45, 0.1); panelR(sg, p[0], p[1], fnx, fnz, 0.45, 3.9, 6.3, banner[shopIdx]); }
      if (realV[shopIdx]) vsignAt(hw - 0.5, realV[shopIdx], 3.9, Math.min(6.7, h));
      if (bill[sh.wall]) { const p = F(0, 0.1); panelR(sg, p[0], p[1], fnx, fnz, hw - 0.3, 3.75, h - 0.3, bill[sh.wall]); }
      if (sh.stall) { stall(-hw * 0.5, sh.stall); stall(hw * 0.5, sh.stall); }
    } else if (lively) {
      if (fl >= 3 && rng() < 0.3) vsignAt((rng() < 0.5 ? -1 : 1) * (hw - 0.5), genV[Math.floor(rng() * genV.length)]);
      if (isShop && rng() < 0.22) awning(AWNINGS[Math.floor(rng() * AWNINGS.length)]);
    }
  }
  for (const c of chunks.values()) {
    for (const [gb, mat] of [[c.walls, wallMat], [c.shops, shopMat]]) {
      if (!gb.n) continue;
      const m = new THREE.Mesh(gb.build(), mat);
      m.matrixAutoUpdate = false;
      root.add(m);
    }
  }
  const buildingCount = data.buildings.length;

  // 충돌용 격자
  const CELL = 12;
  const grid = new Map();
  const key = (cx, cz) => cx * 4096 + cz;
  buildings.forEach((b, i) => {
    const pad = b.r + 1.5;                         // 캐릭터 반지름만큼 여유
    const x0 = Math.floor((b.x - pad) / CELL), x1 = Math.floor((b.x + pad) / CELL);
    const z0 = Math.floor((b.z - pad) / CELL), z1 = Math.floor((b.z + pad) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const k = key(cx, cz);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    }
  });

  // ------------------------------------------------------------ 가로등
  const lampN = data.lamps.length;
  const poleMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.11, 7.2, 6), new THREE.MeshLambertMaterial({ color: 0x3a3f48 }), lampN);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0x8a8d92 });
  const bulbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 10, 8), bulbMat, lampN);
  const m4 = new THREE.Matrix4();
  const glowPos = new Float32Array(lampN * 3);
  data.lamps.forEach(([lx, lz], i) => {
    poleMesh.setMatrixAt(i, m4.makeTranslation(lx, 3.6, lz));
    bulbMesh.setMatrixAt(i, m4.makeTranslation(lx, 4.3, lz));
    glowPos.set([lx, 4.3, lz], i * 3);
  });
  root.add(poleMesh, bulbMesh);
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.BufferAttribute(glowPos, 3));
  const glowMat = new THREE.PointsMaterial({ map: glowTexture(), size: 7, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const glow = new THREE.Points(glowGeo, glowMat);
  glow.frustumCulled = false;
  glow.visible = false;
  root.add(glow);

  // 전봇대 사이 전선 (가까운 다음 전봇대와 잇는다)
  const wire = [];
  for (let i = 0; i < lampN - 1; i++) {
    const [ax, az] = data.lamps[i], [bx, bz] = data.lamps[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L > 46 || L < 4) continue;
    for (const [top, sag] of [[7.0, 0.55], [6.6, 0.8]]) {
      const N = 5;
      for (let k = 0; k < N; k++) {
        const t0 = k / N, t1 = (k + 1) / N;
        wire.push(ax + (bx - ax) * t0, top - sag * 4 * t0 * (1 - t0), az + (bz - az) * t0,
          ax + (bx - ax) * t1, top - sag * 4 * t1 * (1 - t1), az + (bz - az) * t1);
      }
    }
  }
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  root.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x1d2026, transparent: true, opacity: 0.8 })));

  // ------------------------------------------------------------ 벤치
  const benchN = data.benches.length;
  const woodMat = new THREE.MeshLambertMaterial({ color: 0x9a6b3f });
  const seatMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 0.09, 0.48), woodMat, benchN);
  const backMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 0.42, 0.07), woodMat, benchN);
  const legMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.42, 0.36), new THREE.MeshLambertMaterial({ color: 0x4a4f58 }), benchN);
  const benches = [];
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), v3 = new THREE.Vector3();
  data.benches.forEach(([bx, bz, br], i) => {
    const yaw = Math.PI / 2 - br;                 // 앉은 사람이 길 가운데를 보는 방향
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    q.setFromAxisAngle(up, yaw);
    seatMesh.setMatrixAt(i, m4.compose(v3.set(bx, 0.46, bz), q, one));
    backMesh.setMatrixAt(i, m4.compose(v3.set(bx - fx * 0.22, 0.76, bz - fz * 0.22), q, one));
    legMesh.setMatrixAt(i, m4.compose(v3.set(bx, 0.21, bz), q, one));
    benches.push({ x: bx, z: bz, yaw });
  });
  root.add(seatMesh, backMesh, legMesh);

  // ------------------------------------------------------------ 버스킹 무대
  const st = data.stage;
  const stageYaw = Math.PI / 2 - st.rot;
  const stage = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.35, 0.22, 20), new THREE.MeshLambertMaterial({ color: 0x7a4a2a }));
  stage.position.set(st.x, 0.11, st.z);
  root.add(stage);
  const stageLabel = labelSprite('버스킹 무대', { color: '#2a1c05', bg: 'rgba(255,180,84,0.95)' });
  stageLabel.scale.multiplyScalar(0.42);
  stageLabel.position.set(st.x, 2.5, st.z);
  root.add(stageLabel);

  // ------------------------------------------------------------ 거점 이름표
  const labels = [];
  for (const p of data.pois) {
    const sp = labelSprite(p.name, { big: p.kind === 'zone' });
    sp.scale.multiplyScalar(p.kind === 'zone' ? 0.8 : 0.6);
    sp.position.set(p.x, p.kind === 'zone' ? 8.2 : 5.2, p.z);
    root.add(sp);
    labels.push(sp);
  }

  // ------------------------------------------------------------ 질의 함수
  const segs = [];
  for (const r of data.roads) for (let i = 0; i < r.pts.length - 1; i++) segs.push({ r, a: r.pts[i], b: r.pts[i + 1] });

  function nearestRoad(x, z, filter) {
    let best = null;
    for (const s of segs) {
      if (filter && !filter(s.r)) continue;
      const n = nearestOnSegment(x, z, s.a[0], s.a[1], s.b[0], s.b[1]);
      if (!best || n.d < best.d) best = { d: n.d, x: n.x, z: n.z, road: s.r, dir: Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]) };
    }
    return best;
  }

  function zoneAt(x, z) {
    for (const zn of zones) if (pointInPoly(x, z, zn.poly)) return zn;
    return null;
  }

  function nearestDong(x, z) {
    let best = null, bd = Infinity;
    for (const d of data.dongs) {
      const dd = Math.hypot(d.x - x, d.z - z);
      if (dd < bd) { bd = dd; best = d; }
    }
    return best;
  }

  /** 원(반지름 r)을 건물 밖으로 밀어낸다. pos는 {x, z}를 가진 객체 */
  function collide(pos, r) {
    for (let pass = 0; pass < 4; pass++) {
      const list = grid.get(key(Math.floor(pos.x / CELL), Math.floor(pos.z / CELL)));
      if (list) {
        for (const i of list) {
          const b = buildings[i];
          const dx = pos.x - b.x, dz = pos.z - b.z;
          const lx = dx * b.ux + dz * b.uz, lz = dx * b.vx + dz * b.vz;
          const hw = b.w / 2, hd = b.d / 2;
          if (Math.abs(lx) >= hw + r || Math.abs(lz) >= hd + r) continue;
          const cx = Math.max(-hw, Math.min(hw, lx)), cz = Math.max(-hd, Math.min(hd, lz));
          let ox = lx - cx, oz = lz - cz;
          let nlx = lx, nlz = lz;
          if (ox === 0 && oz === 0) {             // 중심이 건물 안: 가장 가까운 면으로
            const px = hw - Math.abs(lx), pz = hd - Math.abs(lz);
            if (px < pz) nlx = Math.sign(lx || 1) * (hw + r); else nlz = Math.sign(lz || 1) * (hd + r);
          } else {
            const dist = Math.hypot(ox, oz);
            if (dist >= r) continue;
            ox /= dist; oz /= dist;
            nlx = cx + ox * r; nlz = cz + oz * r;
          }
          pos.x = b.x + b.ux * nlx + b.vx * nlz;
          pos.z = b.z + b.uz * nlx + b.vz * nlz;
        }
      }
    }
    pos.x = Math.max(B.minX + 2, Math.min(B.maxX - 2, pos.x));
    pos.z = Math.max(B.minZ + 2, Math.min(B.maxZ - 2, pos.z));
  }

  function insideBuilding(x, y, z, pad = 0.25) {
    const list = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return false;
    for (const i of list) {
      const b = buildings[i];
      if (y > b.h) continue;
      const dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx * b.ux + dz * b.uz) < b.w / 2 + pad && Math.abs(dx * b.vx + dz * b.vz) < b.d / 2 + pad) return true;
    }
    return false;
  }

  function nearestBench(x, z, maxDist) {
    let best = null, bd = maxDist;
    for (const b of benches) {
      const dd = Math.hypot(b.x - x, b.z - z);
      if (dd < bd) { bd = dd; best = b; }
    }
    return best;
  }

  // ------------------------------------------------------------ 환경 반영
  const baseGround = new THREE.Color(0xbdb8ae), snowCol = new THREE.Color(0xf2f4f7), c = new THREE.Color();
  const lampOff = new THREE.Color(0x8a8d92), lampOn = new THREE.Color(0xffe2a8);

  /** night 0~1, wet 0~1, snow 0~1 */
  function applyEnvironment({ night, wet, snow }) {
    wallMat.emissiveIntensity = night * 0.95;
    shopMat.emissiveIntensity = night * 0.62;
    bulbMat.color.copy(lampOff).lerp(lampOn, night);
    glowMat.opacity = night * 0.9;
    glow.visible = night > 0.02;
    const k = 1 - wet * 0.38;
    c.copy(baseGround).lerp(snowCol, snow * 0.7).multiplyScalar(k);
    groundMat.color.copy(c);
    c.setScalar(1).lerp(snowCol, snow * 0.45).multiplyScalar(k);
    roadMat.color.copy(c);
    bigRoadMat.color.copy(c);
    paveMat.color.copy(c);
  }

  return {
    data, bounds: B, zones, benches, stage: { x: st.x, z: st.z, yaw: stageYaw },
    collide, insideBuilding, nearestRoad, zoneAt, nearestDong, nearestBench, applyEnvironment,
    buildingCount, shopCount: shops.length,
  };
}
