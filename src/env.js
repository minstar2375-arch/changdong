import * as THREE from 'three';
import { clamp, damp, kstHour, lerp, mulberry32, smoothstep } from './util.js';

const WEATHER_KO = { clear: '맑음', cloudy: '흐림', rain: '비', snow: '눈' };
const TOD_KO = { morning: '아침', day: '낮', evening: '저녁', night: '밤' };

/** WMO 날씨 코드를 네 가지로 줄인다 */
function classify(code) {
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
  if (code === 3 || code === 45 || code === 48) return 'cloudy';
  return 'clear';
}

const hourOf = (iso) => {
  const m = /T(\d{2}):(\d{2})/.exec(iso || '');
  return m ? Number(m[1]) + Number(m[2]) / 60 : null;
};

/** 실제 시각·날씨를 하늘, 조명, 비·눈으로 옮긴다 */
export class Environment {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.real = { weather: 'clear', temp: null, sunrise: 7.3, sunset: 17.3, ok: false };
    this.override = { time: '', weather: '' };
    this.f = { day: 1, overcast: 0, rain: 0, snow: 0, wet: 0, snowCover: 0 };   // 부드럽게 변하는 값
    this.first = true;

    scene.background = new THREE.Color(0x8ec5ff);
    scene.fog = new THREE.Fog(0x8ec5ff, 70, 520);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a8478, 1);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.5);
    scene.add(this.hemi, this.sun, this.sun.target);
    this.playerLight = new THREE.PointLight(0xffd9a0, 0, 16, 1.6);
    scene.add(this.playerLight);

    const rng = mulberry32(5);

    // 별
    const starN = 420, sp = new Float32Array(starN * 3);
    for (let i = 0; i < starN; i++) {
      const a = rng() * Math.PI * 2, e = 0.12 + rng() * 1.4;
      sp.set([Math.cos(a) * Math.cos(e) * 800, Math.sin(e) * 800, Math.sin(a) * Math.cos(e) * 800], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(sg, this.starMat);
    this.stars.frustumCulled = false;
    scene.add(this.stars);

    // 비
    this.rainN = 1500;
    this.rainFull = this.rainOn = this.rainN;
    this.rainBase = new Float32Array(this.rainN * 4);     // x, y, z, 속도
    for (let i = 0; i < this.rainN; i++) this.rainBase.set([rng() * 46 - 23, rng() * 26, rng() * 46 - 23, 20 + rng() * 9], i * 4);
    const rg = new THREE.BufferGeometry();
    this.rainPos = new Float32Array(this.rainN * 6);
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainMat = new THREE.LineBasicMaterial({ color: 0xb9cde0, transparent: true, opacity: 0, depthWrite: false });
    this.rain = new THREE.LineSegments(rg, this.rainMat);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);

    // 눈
    this.snowN = 2600;
    this.snowFull = this.snowOn = this.snowN;
    this.snowBase = new Float32Array(this.snowN * 4);
    for (let i = 0; i < this.snowN; i++) this.snowBase.set([rng() * 46 - 23, rng() * 24, rng() * 46 - 23, rng() * 6.28], i * 4);
    const ng = new THREE.BufferGeometry();
    this.snowPos = new Float32Array(this.snowN * 3);
    ng.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    this.snowMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.2, map: flakeTexture(), sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false });
    this.snow = new THREE.Points(ng, this.snowMat);
    this.snow.frustumCulled = false;
    this.snow.visible = false;
    scene.add(this.snow);

    this.t = 0;
    this.farScale = 1;
    this.fetchWeather();
    this.timer = setInterval(() => this.fetchWeather(), 10 * 60 * 1000);
  }

  async fetchWeather() {
    const { lat, lon } = this.world.data.origin;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      '&current=temperature_2m,weather_code&daily=sunrise,sunset&timezone=Asia%2FSeoul&forecast_days=1';
    try {
      const ctl = new AbortController();
      const to = setTimeout(() => ctl.abort(), 8000);
      const res = await fetch(url, { signal: ctl.signal });
      clearTimeout(to);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      this.real.weather = classify(j.current.weather_code);
      this.real.temp = j.current.temperature_2m;
      this.real.sunrise = hourOf(j.daily?.sunrise?.[0]) ?? this.real.sunrise;
      this.real.sunset = hourOf(j.daily?.sunset?.[0]) ?? this.real.sunset;
      this.real.ok = true;
    } catch (err) {
      this.real.ok = false;       // 실패하면 맑음으로 두고 화면에 알린다
      console.warn('날씨를 불러오지 못했습니다:', err.message);
    }
  }

  /** 화질 단계: far 0~1(보이는 거리), particles 0~1(비·눈 개수) */
  setDetail({ far, particles }) {
    this.farScale = far;
    this.rainOn = Math.max(100, Math.floor(this.rainFull * particles));
    this.snowOn = Math.max(100, Math.floor(this.snowFull * particles));
    this.rain.geometry.setDrawRange(0, this.rainOn * 2);
    this.snow.geometry.setDrawRange(0, this.snowOn);
  }

  get hour() {
    const { sunrise, sunset } = this.real;
    switch (this.override.time) {
      case 'morning': return sunrise + 1.2;
      case 'day': return (sunrise + sunset) / 2;
      case 'evening': return sunset - 0.15;
      case 'night': return 22.5;
      default: return kstHour();
    }
  }

  get weather() { return this.override.weather || this.real.weather; }

  get timeOfDay() {
    const h = this.hour, { sunrise, sunset } = this.real;
    if (h >= sunrise - 0.6 && h < 11) return 'morning';
    if (h >= 11 && h < sunset - 1) return 'day';
    if (h >= sunset - 1 && h < sunset + 2.5) return 'evening';
    return 'night';
  }

  get night() { return 1 - this.f.day; }

  statusText() {
    const real = !this.override.time && !this.override.weather;
    const parts = [`${TOD_KO[this.timeOfDay]}`, WEATHER_KO[this.weather]];
    if (real && this.real.ok && this.real.temp !== null) parts.push(`${Math.round(this.real.temp)}°C`);
    let tail = '미리보기';
    if (real) tail = this.real.ok ? '실제 날씨' : '날씨 연결 안 됨';
    return { parts, tail, real };
  }

  update(dt, camera, player) {
    this.t += dt;
    const h = this.hour, { sunrise, sunset } = this.real, w = this.weather;
    const dayT = smoothstep(sunrise - 0.6, sunrise + 0.7, h) * (1 - smoothstep(sunset - 0.5, sunset + 0.7, h));
    const f = this.f;
    const goal = {
      day: dayT, overcast: w === 'clear' ? 0 : 1, rain: w === 'rain' ? 1 : 0, snow: w === 'snow' ? 1 : 0,
      wet: w === 'rain' ? 1 : 0, snowCover: w === 'snow' ? 1 : 0,
    };
    if (this.first) {
      Object.assign(f, goal);          // 첫 화면은 바로 현재 상태로
      this.first = false;
    } else {
      const rate = { day: 1.4, overcast: 1.4, rain: 1.4, snow: 1.4, wet: 0.5, snowCover: 0.25 };
      for (const k in goal) f[k] = clamp(damp(f[k], goal[k], rate[k], dt), 0, 1);
    }

    // 하늘색
    const golden = Math.max(Math.exp(-(((h - sunset) / 0.75) ** 2)), Math.exp(-(((h - sunrise) / 0.75) ** 2))) * (1 - f.overcast * 0.8);
    const sky = _c1.set(0x0a1028).lerp(_c2.set(0x86c0f5), f.day);
    sky.lerp(_c2.set(0xff9a62), golden * 0.55);
    const grey = _c2.set(0x161a24).lerp(_c3.set(0xa3abb5), f.day);
    sky.lerp(grey, f.overcast * 0.82);
    this.scene.background.copy(sky);
    this.scene.fog.color.copy(sky);
    this.scene.fog.near = lerp(70, 28, Math.max(f.rain, f.snow) * 0.8);
    this.scene.fog.far = lerp(520, 230, Math.max(f.rain, f.snow)) * this.farScale;
    this.scene.fog.near = Math.min(this.scene.fog.near, this.scene.fog.far * 0.4);
    // 안개 너머는 그리지 않는다
    const far = this.scene.fog.far + 12;
    if (Math.abs(camera.far - far) > 1) { camera.far = far; camera.updateProjectionMatrix(); }
    this.stars.scale.setScalar((far * 0.92) / 800);

    // 빛
    const dayFrac = clamp((h - sunrise) / (sunset - sunrise), 0, 1);
    const sx = Math.cos(Math.PI * dayFrac), sy = Math.sin(Math.PI * dayFrac) * 0.75 + 0.12;
    if (f.day > 0.05) this.sun.position.set(player.x + sx * 60, sy * 60, player.z + 28);
    else this.sun.position.set(player.x - 20, 60, player.z + 15);
    this.sun.target.position.set(player.x, 0, player.z);
    const sunCol = _c1.set(0xaab8ff).lerp(_c2.set(0xfff4e0), f.day).lerp(_c3.set(0xffb070), golden * 0.6);
    this.sun.color.copy(sunCol);
    this.sun.intensity = lerp(0.28, 1.75, f.day) * lerp(1, 0.4, f.overcast);
    this.hemi.color.copy(_c1.set(0x5a6aa8).lerp(_c2.set(0xffffff), f.day));
    this.hemi.groundColor.copy(_c1.set(0x23283a).lerp(_c2.set(0x8a8478), f.day));
    this.hemi.intensity = lerp(0.75, 1.15, f.day) * lerp(1, 0.9, f.overcast);
    this.playerLight.position.set(player.x, 2.6, player.z);
    this.playerLight.intensity = this.night * 9;

    this.starMat.opacity = this.night * (1 - f.overcast) * 0.9;
    this.stars.visible = this.starMat.opacity > 0.02;
    this.stars.position.copy(camera.position);

    // 비
    this.rain.visible = f.rain > 0.02;
    if (this.rain.visible) {
      this.rainMat.opacity = f.rain * 0.5;
      const b = this.rainBase, p = this.rainPos;
      for (let i = 0; i < this.rainOn; i++) {
        let y = b[i * 4 + 1] - b[i * 4 + 3] * dt;
        if (y < 0) y += 26;
        b[i * 4 + 1] = y;
        const x = b[i * 4], z = b[i * 4 + 2];
        p[i * 6] = x; p[i * 6 + 1] = y; p[i * 6 + 2] = z;
        p[i * 6 + 3] = x + 0.06; p[i * 6 + 4] = y + 0.75; p[i * 6 + 5] = z;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
      this.rain.position.set(camera.position.x, 0, camera.position.z);
    }

    // 눈
    this.snow.visible = f.snow > 0.02;
    if (this.snow.visible) {
      this.snowMat.opacity = f.snow * 0.95;
      const b = this.snowBase, p = this.snowPos;
      for (let i = 0; i < this.snowOn; i++) {
        let y = b[i * 4 + 1] - 1.5 * dt;
        if (y < 0) y += 24;
        b[i * 4 + 1] = y;
        p[i * 3] = b[i * 4] + Math.sin(this.t * 0.9 + b[i * 4 + 3]) * 0.5;
        p[i * 3 + 1] = y;
        p[i * 3 + 2] = b[i * 4 + 2] + Math.cos(this.t * 0.7 + b[i * 4 + 3]) * 0.5;
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
      this.snow.position.set(camera.position.x, 0, camera.position.z);
    }

    this.world.applyEnvironment({ night: this.night, wet: f.wet, snow: f.snowCover });
  }
}

const _c1 = new THREE.Color(), _c2 = new THREE.Color(), _c3 = new THREE.Color();

function flakeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}
