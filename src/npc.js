import { makeCharacter, poseCharacter } from './character.js';
import { mulberry32, dampAngle } from './util.js';

const SHIRTS = [0x4f8fd8, 0xe2574c, 0x3aa876, 0xf2b134, 0x9a6fd0, 0xf4f1ea, 0x3d4a66, 0xe58fb1];
const PANTS = [0x4a5a86, 0x5a5a5a, 0x8a745c, 0x3a4a66, 0x6f7a8a];
const STYLES = ['bob', 'bun', 'cap', 'tuft', 'bob', 'hood'];
const HAIRS = [0x3a2a22, 0x2a2018, 0x5a3a1c, 0x7a4a2a, 0x1f1f24];
const PACKS = [0x4fb3a5, 0xe58fb1, 0xf2b134, 0x6f8fd8, null];

/** 거리를 오가는 가상 행인과 버스킹 연주자 (실제 접속자가 아니다) */
export class Npcs {
  constructor(scene, world, count = 16) {
    this.world = world;
    this.list = [];
    this.t = 0;
    const rng = mulberry32(2026);
    const B = world.bounds;
    const inside = (x, z) => x > B.minX + 6 && x < B.maxX - 6 && z > B.minZ + 6 && z < B.maxZ - 6;
    const roads = world.data.roads.filter((r) => r.half <= 6.5 && r.pts.length > 1);
    // 상상길 주변 길에 더 많이 배치한다
    const weight = (r) => (r.name === '동서북10길' ? 6 : r.name === '창동거리길' || r.name === '문화의길' ? 3 : 1);
    const pool = [];
    for (const r of roads) for (let i = 0; i < weight(r); i++) pool.push(r);

    let guard = 0;
    while (this.list.length < count && guard++ < 400) {
      const r = pool[Math.floor(rng() * pool.length)];
      const cum = [0];
      for (let i = 1; i < r.pts.length; i++) cum.push(cum[i - 1] + Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]));
      const total = cum[cum.length - 1];
      if (total < 30) continue;
      const npc = {
        pts: r.pts, cum, total,
        s: rng() * total,
        dir: rng() < 0.5 ? 1 : -1,
        speed: 1.0 + rng() * 0.6,
        off: (rng() * 2 - 1) * Math.max(0.6, r.half - 1.2),
        phase: rng() * 6, yaw: 0, x: 0, z: 0, inside,
      };
      this.place(npc);
      if (!inside(npc.x, npc.z)) continue;
      npc.ch = makeCharacter({
        shirt: SHIRTS[Math.floor(rng() * SHIRTS.length)],
        pants: PANTS[Math.floor(rng() * PANTS.length)],
        umbrella: SHIRTS[Math.floor(rng() * SHIRTS.length)],
        style: STYLES[Math.floor(rng() * STYLES.length)],
        hair: HAIRS[Math.floor(rng() * HAIRS.length)],
        pack: PACKS[Math.floor(rng() * PACKS.length)],
      });
      npc.yaw = npc.targetYaw;
      scene.add(npc.ch.group);
      this.list.push(npc);
    }

    // 버스킹 연주자
    const st = world.stage;
    this.busker = makeCharacter({ shirt: 0x6f8fd8, pants: 0x3a3a44, hair: 0x5a3a1c, style: 'cap', pack: 0xe2574c, guitar: true });
    this.shown = this.list.length;
    this.busker.group.position.set(st.x, 0.22, st.z);
    this.busker.group.rotation.y = st.yaw;
    scene.add(this.busker.group);
  }

  place(n) {
    let i = 1;
    while (i < n.cum.length - 1 && n.cum[i] < n.s) i++;
    const a = n.pts[i - 1], b = n.pts[i];
    const seg = n.cum[i] - n.cum[i - 1] || 1;
    const t = (n.s - n.cum[i - 1]) / seg;
    const ux = (b[0] - a[0]) / seg, uz = (b[1] - a[1]) / seg;
    n.x = a[0] + (b[0] - a[0]) * t - uz * n.off;
    n.z = a[1] + (b[1] - a[1]) * t + ux * n.off;
    n.targetYaw = Math.atan2(ux * n.dir, uz * n.dir);
  }

  /** 화면에 보일 행인 수를 줄인다 (저사양 기기용) */
  setShown(count) {
    this.shown = Math.min(count, this.list.length);
    this.list.forEach((n, i) => { n.ch.group.visible = i < this.shown; });
  }

  update(dt, umbrella, px = 0, pz = 0, range = 70) {
    this.t += dt;
    for (let i = 0; i < this.shown; i++) {
      const n = this.list[i];
      const prev = n.s;
      n.s += n.dir * n.speed * dt;
      if (n.s < 0 || n.s > n.total) { n.dir = -n.dir; n.s = Math.max(0, Math.min(n.total, n.s)); }
      this.place(n);
      if (!n.inside(n.x, n.z)) { n.dir = -n.dir; n.s = prev; this.place(n); }
      n.yaw = dampAngle(n.yaw, n.targetYaw, 6, dt);
      n.phase += dt * 2.9 * n.speed;
      // 멀리 있는 행인은 그리지 않는다
      const near = Math.abs(n.x - px) < range && Math.abs(n.z - pz) < range;
      n.ch.group.visible = near;
      if (!near) continue;
      n.ch.group.position.set(n.x, 0, n.z);
      n.ch.group.rotation.y = n.yaw;
      poseCharacter(n.ch, { mode: 'walk', phase: n.phase, t: this.t, umbrella });
    }
    poseCharacter(this.busker, { mode: 'strum', t: this.t });
  }
}
