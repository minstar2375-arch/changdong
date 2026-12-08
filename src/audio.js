import { clamp, mulberry32 } from './util.js';

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * 구역마다 다른 음악. 한 마디 = 16스텝. step(i, bar, rng) → 연주할 음 목록
 * 모든 소리는 브라우저에서 즉석으로 합성한다(음원 파일 없음, 임시 음악).
 */
const THEMES = {
  // 상상길: 통기타 버스킹 (G – Em – C – D)
  sangsang: {
    bpm: 96,
    chords: [[55, 59, 62], [52, 55, 59], [48, 52, 55], [50, 54, 57]],
    step(i, chord, rng) {
      const out = [];
      if (i === 0 || i === 8) out.push({ m: chord[0] - 12, type: 'bass', g: 0.5, d: 0.5 });
      if (i % 2 === 0) {
        const order = [0, 1, 2, 1, 0, 2, 1, 2];
        out.push({ m: chord[order[i / 2]] + 12, type: 'pluck', g: 0.34, d: 0.55 });
      }
      if (i % 4 === 2 && rng() < 0.55) {
        const penta = [67, 69, 71, 74, 76, 79];
        out.push({ m: penta[Math.floor(rng() * penta.length)], type: 'pluck', g: 0.3, d: 0.8 });
      }
      return out;
    },
  },
  // 골목: 잔잔한 연주곡 (Cmaj7 – Am7 – Fmaj7 – G6)
  alley: {
    bpm: 70,
    chords: [[48, 52, 55, 59], [45, 48, 52, 55], [41, 45, 48, 52], [43, 47, 50, 52]],
    step(i, chord, rng) {
      const out = [];
      if (i === 0) out.push({ m: chord[0] - 12, type: 'bass', g: 0.32, d: 1.6 });
      if (i < 8 && i % 2 === 0) out.push({ m: chord[i / 2] + 12, type: 'soft', g: 0.2, d: 1.8 });
      if (i === 10 && rng() < 0.6) out.push({ m: chord[2] + 24, type: 'soft', g: 0.14, d: 1.4 });
      return out;
    },
  },
  // 오동동: 옛 가요풍 (Am – Dm – E7 – Am)
  odong: {
    bpm: 108,
    chords: [[45, 48, 52], [50, 53, 57], [52, 56, 59], [45, 48, 52]],
    step(i, chord, rng) {
      const out = [];
      if (i === 0 || i === 8) out.push({ m: chord[0] - 12, type: 'bass', g: 0.5, d: 0.32 });
      if (i === 4 || i === 12) {
        out.push({ m: chord[2] - 12, type: 'bass', g: 0.4, d: 0.3 });
        for (const n of chord) out.push({ m: n + 12, type: 'reed', g: 0.085, d: 0.16 });
      }
      if (i % 8 === 0) {
        const scale = [69, 71, 72, 74, 76, 77, 80];
        this.mel = clamp((this.mel ?? 3) + Math.floor(rng() * 3) - 1, 0, scale.length - 1);
        out.push({ m: scale[this.mel], type: 'reed', g: 0.11, d: 0.9 });
      }
      return out;
    },
  },
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.scene = { zone: 'alley', stageDist: 999, tod: 'day', weather: 'clear', traffic: 0 };
    this.stepIndex = 0;
    this.nextTime = 0;
    this.themeId = 'alley';
    this.rng = mulberry32(11);
    this.nextBird = 0;
  }

  /** 사용자의 첫 터치 뒤에 호출해야 소리가 난다 */
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);

    this.music = ctx.createGain();
    this.music.gain.value = 0;
    this.music.connect(this.master);

    // 잡음 버퍼 (비, 발소리, 거리 소음)
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    this.rainGain = this.loopNoise('highpass', 1800, 0);
    this.rainLow = this.loopNoise('bandpass', 500, 0);
    this.trafficGain = this.loopNoise('lowpass', 180, 0);

    this.nextTime = ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.tick(), 90);
    ctx.resume?.();
  }

  loopNoise(type, freq, gain) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(this.master);
    src.start();
    return g;
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  setScene(s) { Object.assign(this.scene, s); }

  note({ m, type, g, d }, t, transpose = 0, vol = 1) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const f = mtof(m + transpose);
    osc.frequency.value = f;
    const peak = g * vol;
    if (type === 'pluck') {
      osc.type = 'triangle'; lp.frequency.value = 2600;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(peak, t + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, t + d);
    } else if (type === 'soft') {
      osc.type = 'sine'; lp.frequency.value = 1800;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(peak, t + 0.05);
      env.gain.exponentialRampToValueAtTime(0.0001, t + d);
    } else if (type === 'reed') {
      osc.type = 'square'; lp.frequency.value = 1300;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(peak, t + 0.03);
      env.gain.setValueAtTime(peak, t + d * 0.7);
      env.gain.exponentialRampToValueAtTime(0.0001, t + d);
    } else {
      osc.type = 'triangle'; lp.frequency.value = 500;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(peak, t + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, t + d);
    }
    osc.connect(lp).connect(env).connect(this.music);
    osc.start(t);
    osc.stop(t + d + 0.05);
  }

  tick() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const s = this.scene, now = ctx.currentTime;

    // 구역·시간대에 따른 음악 크기
    const todVol = { morning: 0.55, day: 1, evening: 1.15, night: 0.5 }[s.tod] ?? 1;
    let zoneVol = 0.3;
    if (s.zone === 'sangsang') zoneVol = 0.28 + 0.72 * Math.pow(clamp(1 - s.stageDist / 65, 0, 1), 1.4);
    else if (s.zone === 'odong') zoneVol = 0.5;
    else if (s.zone === 'bigroad') zoneVol = 0.07;
    this.music.gain.setTargetAtTime(zoneVol * todVol * 0.55, now, 0.4);

    const raining = s.weather === 'rain';
    this.rainGain.gain.setTargetAtTime(raining ? 0.11 : 0, now, 0.8);
    this.rainLow.gain.setTargetAtTime(raining ? 0.05 : 0, now, 0.8);
    this.trafficGain.gain.setTargetAtTime(0.02 + s.traffic * 0.2, now, 0.6);

    // 아침·맑은 날에는 새소리
    if (s.tod === 'morning' && s.weather === 'clear' && now > this.nextBird) {
      this.nextBird = now + 1.5 + Math.random() * 4.5;
      this.bird(now + 0.05);
    }

    // 음표 예약
    if (this.nextTime < now) this.nextTime = now + 0.05;
    while (this.nextTime < now + 0.3) {
      const i = this.stepIndex % 16;
      if (i === 0) {
        const want = THEMES[s.zone] ? s.zone : 'alley';
        if (want !== this.themeId) { this.themeId = want; this.stepIndex = 0; }
      }
      const theme = THEMES[this.themeId];
      const tempo = { morning: 0.88, day: 1, evening: 1.04, night: 0.82 }[s.tod] ?? 1;
      const stepDur = 60 / (theme.bpm * tempo) / 4;
      const bar = Math.floor(this.stepIndex / 16) % theme.chords.length;
      const transpose = s.tod === 'night' ? -5 : 0;
      for (const n of theme.step(i, theme.chords[bar], this.rng)) this.note(n, this.nextTime, transpose);
      this.nextTime += stepDur;
      this.stepIndex++;
    }
  }

  bird(t) {
    const ctx = this.ctx;
    const n = 2 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const t0 = t + k * 0.13, f0 = 2600 + Math.random() * 1200;
      o.type = 'sine';
      o.frequency.setValueAtTime(f0, t0);
      o.frequency.exponentialRampToValueAtTime(f0 * 1.35, t0 + 0.07);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.035, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
      o.connect(g).connect(this.master);
      o.start(t0); o.stop(t0 + 0.12);
    }
  }

  burst(freq, type, gain, dur) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 1.5, dur + 0.02);
  }

  /** 발걸음 */
  step(running) {
    const wet = this.scene.weather === 'rain';
    this.burst(wet ? 1400 : 900, wet ? 'highpass' : 'bandpass', running ? 0.1 : 0.065, wet ? 0.11 : 0.06);
  }

  jump() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(300, t);
    o.frequency.exponentialRampToValueAtTime(620, t + 0.14);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.2);
  }

  land() { this.burst(260, 'lowpass', 0.22, 0.09); }
}
