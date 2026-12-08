import * as THREE from 'three';

/*
 * 2.5등신 캐릭터. 머리가 크고 팔다리가 짧으며, 큰 눈·볼터치·작은 입이 있다.
 * 도형 수는 적게 유지해 저사양 기기에서도 가볍다.
 */
const HIP = 0.36;

const geo = {
  torso: new THREE.SphereGeometry(0.2, 14, 10),
  head: new THREE.SphereGeometry(0.3, 18, 14),
  cap: new THREE.SphereGeometry(0.318, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
  fringe: new THREE.SphereGeometry(0.3, 14, 4, Math.PI * 0.2, Math.PI * 0.6, Math.PI * 0.2, Math.PI * 0.13),
  ball: new THREE.SphereGeometry(1, 12, 10),
  eye: new THREE.SphereGeometry(0.052, 10, 8),
  shine: new THREE.SphereGeometry(0.018, 6, 5),
  blush: new THREE.CircleGeometry(0.05, 12),
  mouth: new THREE.TorusGeometry(0.036, 0.009, 5, 10, Math.PI),
  arm: new THREE.CylinderGeometry(0.058, 0.05, 0.2, 8),
  leg: new THREE.CylinderGeometry(0.078, 0.07, 0.24, 8),
  brim: new THREE.CylinderGeometry(0.2, 0.2, 0.025, 14, 1, false, -Math.PI / 2, Math.PI),
  tuft: new THREE.ConeGeometry(0.035, 0.16, 6),
  pack: new THREE.BoxGeometry(0.26, 0.26, 0.12),
  blob: new THREE.CircleGeometry(0.32, 18),
  pole: new THREE.CylinderGeometry(0.012, 0.012, 0.95, 6),
  canopy: new THREE.ConeGeometry(0.68, 0.26, 12, 1, true),
  guitarBody: new THREE.BoxGeometry(0.28, 0.34, 0.08),
  guitarNeck: new THREE.BoxGeometry(0.05, 0.4, 0.035),
};
const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false });
const poleMat = new THREE.MeshLambertMaterial({ color: 0x555a63 });
// 캐릭터 한 명을 몇 개의 덩어리로만 그리도록, 색을 꼭짓점에 넣고 재질 하나를 같이 쓴다
const bodyMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2e2824 });
const SHOE = 0xfaf7f0, EYE = 0x231c20, BLUSH = 0xff9aa5, MOUTH = 0xb0524a;

const _m = new THREE.Matrix4(), _n = new THREE.Matrix3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Color();

/** 여러 도형을 하나의 도형으로 합친다 */
class Bake {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; this.n = 0; }

  add(g, color, { p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0] } = {}) {
    _m.compose(_v.set(p[0], p[1], p[2]), _q.setFromEuler(_e.set(r[0], r[1], r[2])), new THREE.Vector3(s[0], s[1], s[2]));
    _n.getNormalMatrix(_m);
    _c.set(color);
    const P = g.attributes.position, N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(_m);
      this.pos.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(N, i).applyMatrix3(_n).normalize();
      this.nor.push(_v.x, _v.y, _v.z);
      this.col.push(_c.r, _c.g, _c.b);
    }
    const I = g.index;
    for (let i = 0; i < I.count; i++) this.idx.push(I.getX(i) + this.n);
    this.n += P.count;
    return this;
  }

  ball(color, r, x, y, z, sx = 1, sy = 1, sz = 1) { return this.add(geo.ball, color, { p: [x, y, z], s: [r * sx, r * sy, r * sz] }); }

  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return new THREE.Mesh(g, bodyMat);
  }
}

const eyeGeo = new Bake()
  .add(geo.eye, EYE, { s: [1, 1.28, 0.5] })
  .add(geo.shine, 0xffffff, { p: [0.016, 0.026, 0.03], s: [1, 1, 1] })
  .mesh().geometry;
let seedCount = 0;

/**
 * 귀여운 캐릭터. 앞은 +z 방향.
 * style: hood(곰돌이 후드) | bob(단발) | bun(양갈래 똥머리) | cap(야구모자) | tuft(삐친 머리)
 */
export function makeCharacter({ shirt = 0xffb454, pants = 0x4a5a86, skin = 0xffd6bc, hair = 0x3a2a22, umbrella = 0xe2574c, pack = 0x4fb3a5, style = 'hood', guitar = false } = {}) {
  const group = new THREE.Group();
  const rig = new THREE.Group();
  group.add(rig);

  const blob = new THREE.Mesh(geo.blob, blobMat);
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.12;
  blob.renderOrder = 1;
  group.add(blob);

  const body = new THREE.Group();
  body.position.y = HIP;
  rig.add(body);

  const hooded = style === 'hood';
  const tb = new Bake().add(geo.torso, shirt, { p: [0, 0.2, 0], s: [1, 1.18, 0.9] });
  if (pack !== null && !guitar) tb.add(geo.pack, pack, { p: [0, 0.24, -0.2] });
  if (hooded) tb.ball(shirt, 0.15, 0, 0.42, -0.13, 1.2, 0.7, 0.8);       // 목 뒤 후드 주름
  if (guitar) {
    tb.add(geo.guitarBody, 0xc98a3c, { p: [0.02, 0.16, 0.2], r: [0, 0, -1.05] });
    tb.add(geo.guitarNeck, 0x4a2f1a, { p: [0.02 + Math.sin(1.05) * 0.36, 0.16 + Math.cos(1.05) * 0.36, 0.2], r: [0, 0, -1.05] });
  }
  body.add(tb.mesh());

  // 머리와 얼굴
  const head = new THREE.Group();
  head.position.y = 0.66;
  body.add(head);
  const capCol = hooded ? shirt : style === 'cap' ? (pack ?? 0x4fb3a5) : hair;
  const hb = new Bake()
    .add(geo.head, skin, { s: [1.06, 0.98, 1] })
    .add(geo.cap, capCol, { s: [1.06, 1, 1.02], r: [hooded ? -0.5 : -0.4, 0, 0] })
    .add(geo.fringe, hair, { s: [1.07, 1.02, 1.03], r: [0, -Math.PI / 2, 0] });
  if (hooded) {
    hb.ball(shirt, 0.09, -0.2, 0.27, -0.02, 1, 1, 0.7).ball(shirt, 0.09, 0.2, 0.27, -0.02, 1, 1, 0.7);
    hb.ball(skin, 0.05, -0.2, 0.265, 0.03, 1, 1, 0.5).ball(skin, 0.05, 0.2, 0.265, 0.03, 1, 1, 0.5);
  } else if (style === 'bob') {
    hb.ball(hair, 0.13, -0.26, -0.08, -0.03, 0.7, 1.5, 1.2).ball(hair, 0.13, 0.26, -0.08, -0.03, 0.7, 1.5, 1.2);
    hb.ball(hair, 0.29, 0, -0.06, -0.08, 1.02, 1, 0.9);
  } else if (style === 'bun') {
    hb.ball(hair, 0.1, -0.2, 0.3, -0.04).ball(hair, 0.1, 0.2, 0.3, -0.04);
  } else if (style === 'cap') {
    hb.add(geo.brim, capCol, { p: [0, 0.13, 0.2], r: [0.12, 0, 0] });
  } else {
    hb.add(geo.tuft, hair, { p: [0.03, 0.36, 0], r: [0, 0, -0.45] });
  }
  for (const sx of [-1, 1]) hb.add(geo.blush, BLUSH, { p: [sx * 0.2, -0.105, 0.238], r: [0, sx * 0.72, 0], s: [1.15, 0.75, 1] });
  hb.add(geo.mouth, MOUTH, { p: [0, -0.105, 0.293], r: [0, 0, Math.PI] });
  head.add(hb.mesh());
  const eyes = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, bodyMat);
    eye.position.set(sx * 0.115, -0.025, 0.275);
    head.add(eye);
    eyes.push(eye);
  }

  const mkArm = (sx) => {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.2, 0.33, 0);
    pivot.add(new Bake().add(geo.arm, shirt, { p: [0, -0.1, 0] }).ball(skin, 0.062, 0, -0.23, 0).mesh());
    body.add(pivot);
    return pivot;
  };
  const armL = mkArm(-1), armR = mkArm(1);

  const mkLeg = (sx) => {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.095, HIP, 0);
    pivot.add(new Bake().add(geo.leg, pants, { p: [0, -0.14, 0] }).ball(SHOE, 0.1, 0, -0.3, 0.035, 0.85, 0.6, 1.25).mesh());
    rig.add(pivot);
    return pivot;
  };
  const legL = mkLeg(-1), legR = mkLeg(1);

  // 우산 (비 올 때만 보임)
  const umb = new THREE.Group();
  const pole = new THREE.Mesh(geo.pole, poleMat);
  pole.position.set(0.25, HIP + 0.72, 0.14);
  const canopy = new THREE.Mesh(geo.canopy, new THREE.MeshLambertMaterial({ color: umbrella, side: THREE.DoubleSide }));
  canopy.position.set(0.12, HIP + 1.28, 0.06);
  umb.add(pole, canopy);
  umb.visible = false;
  rig.add(umb);

  return { group, rig, body, head, armL, armR, legL, legR, umb, blob, eyes, seed: (seedCount++ * 1.7) % 5 };
}

/**
 * 자세를 잡는다.
 * mode: idle | walk | run | jump | sit | wave | dance | strum
 * phase: 걸음 위상(라디안), t: 경과 시간(초), lift: 지면에서 뜬 높이, seat: 앉은 엉덩이 높이
 */
export function poseCharacter(ch, { mode, phase = 0, t = 0, lift = 0, seat = 0.12, umbrella = false }) {
  const { rig, body, head, armL, armR, legL, legR, umb, blob, eyes } = ch;
  let rigY = lift, bodyTilt = 0, bodyBob = 0, bodyYaw = 0, headTilt = 0, headNod = 0, squash = 1;
  let lx = 0, rx = 0, alx = 0, arx = 0, alz = -0.22, arz = 0.22;

  if (mode === 'walk' || mode === 'run') {
    const run = mode === 'run';
    const A = run ? 1.0 : 0.62;
    lx = Math.sin(phase) * A;
    rx = -Math.sin(phase) * A;
    alx = -Math.sin(phase) * A * 0.9;
    arx = Math.sin(phase) * A * 0.9;
    bodyBob = Math.abs(Math.cos(phase)) * (run ? 0.07 : 0.04);
    bodyTilt = run ? 0.24 : 0.05;
    headTilt = Math.sin(phase) * (run ? 0.05 : 0.07);      // 아장아장 좌우로 까딱
    if (run) { alz = -0.5; arz = 0.5; }
  } else if (mode === 'jump') {
    lx = -0.45; rx = 0.35;
    alx = -0.4; arx = -0.4;
    alz = -2.2; arz = 2.2;                    // 만세
    squash = 1.06;
  } else if (mode === 'sit') {
    rigY = seat - HIP;
    lx = rx = -Math.PI / 2 + 0.1;
    alx = arx = -0.5;
    headTilt = Math.sin(t * 0.8) * 0.07;
  } else if (mode === 'wave') {
    arz = 2.55 + Math.sin(t * 11) * 0.4;
    arx = 0;
    headTilt = 0.14;
    bodyBob = Math.abs(Math.sin(t * 5.5)) * 0.02;
  } else if (mode === 'dance') {
    const s = Math.sin(t * 7.5), c = Math.cos(t * 7.5);
    bodyBob = Math.abs(s) * 0.09;
    bodyYaw = Math.sin(t * 3.75) * 0.55;
    alz = -1.9 + s * 0.6; arz = 1.9 + s * 0.6;
    lx = s * 0.35; rx = -s * 0.35;
    headTilt = c * 0.16;
    squash = 1 + Math.abs(s) * 0.05;
  } else if (mode === 'strum') {
    arx = -0.75 + Math.sin(t * 8) * 0.22;
    arz = -0.25;
    alx = -1.15; alz = 0.45;
    bodyBob = Math.abs(Math.sin(t * 2)) * 0.015;
    headTilt = Math.sin(t * 2) * 0.1;
  } else {
    bodyBob = Math.sin(t * 2.1) * 0.01;       // 숨쉬기
    headNod = Math.sin(t * 0.7 + ch.seed) * 0.04;
  }

  if (umbrella && mode !== 'wave' && mode !== 'dance' && mode !== 'strum') {
    arx = -1.35; arz = 0.1;                   // 오른손으로 우산을 든다
  }

  rig.position.y = rigY;
  body.position.y = HIP + bodyBob;
  body.rotation.x = bodyTilt;
  body.rotation.y = bodyYaw;
  body.scale.y = squash;
  head.rotation.z = headTilt;
  head.rotation.x = headNod;
  legL.rotation.x = lx; legR.rotation.x = rx;
  armL.rotation.x = alx; armR.rotation.x = arx;
  armL.rotation.z = alz; armR.rotation.z = arz;
  umb.visible = umbrella;
  // 눈 깜빡임
  const blink = (t + ch.seed) % 3.6 < 0.12 ? 0.12 : 1;
  eyes[0].scale.y = eyes[1].scale.y = blink;
  blob.scale.setScalar(Math.max(0.45, 1 - lift * 0.45));
}
