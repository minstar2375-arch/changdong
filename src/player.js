import { makeCharacter, poseCharacter } from './character.js';
import { dampAngle, damp } from './util.js';

const WALK = 2.7, RUN = 5.6, GRAVITY = 15, JUMP_V = 5.4, RADIUS = 0.36;

export class Player {
  constructor(scene, world) {
    this.world = world;
    this.ch = makeCharacter({ style: 'hood' });
    scene.add(this.ch.group);
    const s = world.data.spawn;
    this.x = s.x; this.z = s.z; this.y = 0; this.vy = 0;
    this.yaw = Math.atan2(Math.cos(s.yaw), Math.sin(s.yaw));   // 길 방향을 본다
    this.speed = 0;
    this.phase = 0;
    this.t = 0;
    this.mode = 'idle';
    this.sitting = false;
    this.seat = 0.12;
    this.emote = null;
    this.emoteUntil = 0;
    this.umbrella = false;
    this.onStep = null;      // 발걸음 소리 콜백
    this.onJump = null;
    this.onLand = null;
    this.sync();
  }

  get grounded() { return this.y <= 0.0001; }

  teleport(x, z, yaw) {
    this.x = x; this.z = z; this.y = 0; this.vy = 0;
    if (yaw !== undefined) this.yaw = yaw;
    this.sitting = false; this.emote = null;
    const p = { x: this.x, z: this.z };
    this.world.collide(p, RADIUS);
    this.x = p.x; this.z = p.z;
    this.sync();
  }

  jump() {
    if (!this.grounded) return;
    this.sitting = false; this.emote = null;
    this.vy = JUMP_V; this.y = 0.001;
    this.onJump?.();
  }

  /** 앉기·일어서기. 벤치 근처면 벤치에 앉는다. 앉은 곳이 벤치인지 돌려준다 */
  toggleSit() {
    if (!this.grounded) return null;
    if (this.sitting) { this.sitting = false; return 'stand'; }
    this.emote = null;
    const bench = this.world.nearestBench(this.x, this.z, 2.2);
    if (bench) {
      this.x = bench.x; this.z = bench.z; this.yaw = bench.yaw; this.seat = 0.56;
    } else {
      this.seat = 0.12;
    }
    this.sitting = true;
    return bench ? 'bench' : 'ground';
  }

  doEmote(name) {
    if (!this.grounded) return;
    this.sitting = false;
    if (name === 'dance' && this.emote === 'dance') { this.emote = null; return; }
    this.emote = name;
    this.emoteUntil = this.t + (name === 'wave' ? 2.2 : 600);
  }

  /** move: {x, y} 화면 기준 입력, camYaw: 카메라가 보는 방향 */
  update(dt, move, running, camYaw) {
    this.t += dt;
    const mag = Math.hypot(move.x, move.y);
    const moving = mag > 0;
    if (moving) { this.sitting = false; this.emote = null; }
    if (this.emote && this.t > this.emoteUntil) this.emote = null;

    let target = 0;
    if (moving) {
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
      const rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
      const dx = fx * move.y + rx * move.x, dz = fz * move.y + rz * move.x;
      const len = Math.hypot(dx, dz) || 1;
      this.yaw = dampAngle(this.yaw, Math.atan2(dx / len, dz / len), 12, dt);
      target = (running ? RUN : WALK) * Math.min(1, mag);
    }
    this.speed = damp(this.speed, target, moving ? 10 : 14, dt);
    if (this.speed < 0.02) this.speed = 0;

    if (this.speed > 0) {
      const p = { x: this.x + Math.sin(this.yaw) * this.speed * dt, z: this.z + Math.cos(this.yaw) * this.speed * dt };
      this.world.collide(p, RADIUS);
      this.x = p.x; this.z = p.z;
    }

    if (!this.grounded || this.vy > 0) {
      this.vy -= GRAVITY * dt;
      this.y += this.vy * dt;
      if (this.y <= 0) { this.y = 0; this.vy = 0; this.onLand?.(); }
    }

    // 걸음 위상과 발걸음 소리
    if (this.speed > 0.2 && this.grounded) {
      const before = Math.floor(this.phase / Math.PI);
      this.phase += dt * (this.speed > WALK + 0.6 ? 2.25 : 2.9) * this.speed;
      if (Math.floor(this.phase / Math.PI) !== before) this.onStep?.(this.speed > WALK + 0.6);
    }

    if (!this.grounded) this.mode = 'jump';
    else if (this.sitting) this.mode = 'sit';
    else if (this.speed > WALK + 0.6) this.mode = 'run';
    else if (this.speed > 0.2) this.mode = 'walk';
    else if (this.emote) this.mode = this.emote;
    else this.mode = 'idle';

    this.sync();
  }

  sync() {
    const g = this.ch.group;
    g.position.set(this.x, 0, this.z);
    g.rotation.y = this.yaw;
    poseCharacter(this.ch, { mode: this.mode, phase: this.phase, t: this.t, lift: this.y, seat: this.seat, umbrella: this.umbrella });
  }
}
