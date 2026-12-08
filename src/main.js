import * as THREE from 'three';
import { buildWorld } from './world.js';
import { Player } from './player.js';
import { Npcs } from './npc.js';
import { Environment } from './env.js';
import { AudioEngine } from './audio.js';
import { Input } from './input.js';
import { Ui } from './ui.js';
import { clamp, damp } from './util.js';

const $ = (id) => document.getElementById(id);

async function boot() {
  const canvas = $('scene');
  // ------------------------------------------------------------ 기기에 맞춘 화질
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const dpr = window.devicePixelRatio || 1;
  const forced = new URLSearchParams(location.search).get('q');            // ?q=low 로 저사양 화면을 미리 볼 수 있다
  const weak = (navigator.deviceMemory || 4) <= 3 || (navigator.hardwareConcurrency || 4) <= 4;
  const low = forced === 'low' || (forced !== 'high' && touch && weak);
  const quality = {
    low,
    pr: low ? Math.min(dpr, 1.25) : touch ? Math.min(dpr, 1.75) : Math.min(dpr, 2),
    minPr: Math.min(dpr, 0.8),
    level: low ? 1 : 2,                 // 2 넓게 보기, 1 보통, 0 가볍게
    acc: 0, frames: 0, slow: 0, warm: 3, probe: null, capped: 0,
  };
  const LEVELS = [
    { far: 0.42, particles: 0.3, npcs: 6 },
    { far: 0.68, particles: 0.6, npcs: 11 },
    { far: 1, particles: 1, npcs: 16 },
  ];

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !touch, powerPreference: 'high-performance' });
  renderer.setPixelRatio(quality.pr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.25, 600);

  const res = await fetch('./data/changdong.json');
  if (!res.ok) throw new Error(`지도 데이터를 불러오지 못했습니다 (HTTP ${res.status})`);
  const data = await res.json();

  const world = buildWorld(scene, data, { low });
  const player = new Player(scene, world);
  const npcs = new Npcs(scene, world);
  const env = new Environment(scene, world);
  const audio = new AudioEngine();
  const input = new Input(canvas);
  const ui = new Ui({ world, player, env, input, audio });

  player.onStep = (running) => audio.step(running);
  player.onJump = () => audio.jump();
  player.onLand = () => audio.land();

  // ------------------------------------------------------------ 카메라
  const cam = { yaw: player.yaw, pitch: 0.26, dist: 5.2, shown: 5.2 };
  ui.onTeleport = () => { cam.yaw = player.yaw; };

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 68 : 58;          // 세로 화면에서는 조금 넓게
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  resize();

  function updateCamera(dt, move) {
    cam.yaw -= input.camDX * 0.0055;
    cam.pitch = clamp(cam.pitch + input.camDY * 0.0045, 0.06, 1.25);
    cam.dist = clamp(cam.dist + input.zoom, 2.2, 14);
    // 화면을 직접 돌리지 않는 동안에는 좌우 이동에 맞춰 화면이 따라 돈다
    // (앞으로 가며 방향을 틀 때만. 옆걸음만 할 때는 화면이 돌지 않는다)
    if (input.pointers.size === 0 && input.now() - input.lastCamInput > 0.8) {
      cam.yaw -= move.x * 1.5 * clamp(move.y * 1.6, 0, 1) * dt;
    }

    const tx = player.x, ty = 1.12 + player.y * 0.6, tz = player.z;
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const dx = -Math.sin(cam.yaw) * cp, dy = sp, dz = -Math.cos(cam.yaw) * cp;

    // 건물에 가려지면 카메라를 당긴다
    let want = cam.dist;
    for (let d = 0.6; d <= cam.dist; d += 0.4) {
      if (world.insideBuilding(tx + dx * d, ty + dy * d, tz + dz * d)) { want = Math.max(1.1, d - 0.5); break; }
    }
    cam.shown = want < cam.shown ? want : damp(cam.shown, want, 5, dt);
    camera.position.set(tx + dx * cam.shown, Math.max(0.4, ty + dy * cam.shown), tz + dz * cam.shown);
    camera.lookAt(tx, ty, tz);
  }

  // ------------------------------------------------------------ 위치 이름, 소리 장면
  let sceneAcc = 1, place = '창동';
  function updatePlace(dt) {
    sceneAcc += dt;
    if (sceneAcc < 0.25) return;
    sceneAcc = 0;
    const zone = world.zoneAt(player.x, player.z);
    const road = world.nearestRoad(player.x, player.z);
    const bigRoad = world.nearestRoad(player.x, player.z, (r) => r.half >= 7);
    const dong = world.nearestDong(player.x, player.z);
    const roadName = road && road.d < road.road.half + 6 && road.road.name ? road.road.name : '';
    const head = zone ? zone.name : dong ? dong.name : '창동';
    place = roadName && !head.includes(roadName) ? `${head} · ${roadName}` : head;

    const traffic = bigRoad ? clamp(1 - (bigRoad.d - bigRoad.road.half) / 45, 0, 1) : 0;
    let zid = 'alley';
    if (zone) zid = zone.id;
    else if (traffic > 0.75) zid = 'bigroad';
    audio.setScene({
      zone: zid,
      stageDist: Math.hypot(player.x - world.stage.x, player.z - world.stage.z),
      tod: env.timeOfDay,
      weather: env.weather,
      traffic,
    });
  }

  // ------------------------------------------------------------ 화질 자동 조절
  // 화면이 느리면 먼저 해상도를, 그다음 보이는 거리·행인·비눈 개수를 줄인다.
  // 줄여도 빨라지지 않으면(화면 주사율 제한인 경우) 되돌리고 더 줄이지 않는다.
  function applyLevel() {
    const L = LEVELS[quality.level];
    env.setDetail(L);
    npcs.setShown(L.npcs);
  }
  function setPr(v) { quality.pr = v; renderer.setPixelRatio(v); resize(); }
  applyLevel();

  function tune(ms) {
    const q = quality;
    if (q.warm > 0) { q.warm--; return; }
    if (q.probe) {
      if (ms > q.probe.ms * 0.9) { q.probe.undo(); q.capped = ms; }
      q.probe = null;
      return;
    }
    if (q.capped) { if (ms > q.capped * 1.3) q.capped = 0; else return; }
    if (ms <= 22) { q.slow = 0; return; }
    if (++q.slow < 2) return;
    q.slow = 0;
    if (q.pr > q.minPr + 0.01) {
      const old = q.pr;
      setPr(Math.max(q.minPr, q.pr * 0.8));
      q.probe = { ms, undo: () => setPr(old) };
    } else if (q.level > 0) {
      q.level--; applyLevel();
      q.probe = { ms, undo: () => { q.level++; applyLevel(); } };
    }
  }

  // 그래픽 장치가 끊기면(메모리 부족 등) 멈춘 화면으로 두지 않고 다시 불러온다
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ui.toast('화면을 다시 불러옵니다', 8000); });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  document.addEventListener('visibilitychange', () => { last = performance.now(); quality.acc = 0; quality.frames = 0; });

  // ------------------------------------------------------------ 반복
  let started = false, last = performance.now();
  const noMove = { x: 0, y: 0 };

  function frame(now) {
    const raw = (now - last) / 1000;
    const dt = clamp(raw, 0, 0.05);
    last = now;
    if (started && raw > 0 && raw < 0.25) {
      quality.acc += raw; quality.frames++;
      if (quality.acc >= 1.5) { const ms = (quality.acc / quality.frames) * 1000; quality.acc = 0; quality.frames = 0; tune(ms); }
    }

    let move = noMove;
    if (started) {
      move = input.move();
      for (const a of input.queue) {
        if (a === 'jump') player.jump();
        else if (a === 'sit') {
          const r = player.toggleSit();
          if (r === 'bench') ui.toast('벤치에 앉았습니다');
        } else if (a === 'wave' || a === 'dance') player.doEmote(a);
        else if (a === 'mute') ui.toggleMute();
      }
    }
    player.umbrella = env.f.rain > 0.4;
    player.update(dt, move, input.running, cam.yaw);
    npcs.update(dt, env.f.rain > 0.4, player.x, player.z, 30 + 50 * LEVELS[quality.level].far);
    if (!started) cam.yaw += dt * 0.12;          // 시작 화면에서는 천천히 둘러본다
    updateCamera(dt, move);
    env.update(dt, camera, player);
    updatePlace(dt);
    if (started) ui.update(dt, place);
    input.endFrame();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ------------------------------------------------------------ 시작
  const btn = $('btn-start');
  btn.disabled = false;
  btn.textContent = '거리 걷기 시작';
  btn.addEventListener('click', () => {
    audio.init();
    $('start').hidden = true;
    ui.show();
    input.enabled = true;
    started = true;
    cam.yaw = player.yaw;
    canvas.focus?.();
    ui.toast(input.isTouch ? '왼쪽 조이스틱으로 걷고, 화면을 밀어 둘러보세요' : 'WASD로 걷고, 마우스로 끌어 둘러보세요', 4200);
  });

  // 확인용 (개발자 도구에서 window.changdong)
  window.changdong = { scene, camera, renderer, world, player, npcs, env, audio, input, ui, cam, quality };
}

boot().catch((err) => {
  console.error(err);
  const e = $('start-error');
  e.hidden = false;
  e.textContent = `시작하지 못했습니다: ${err.message}`;
  $('btn-start').textContent = '불러오기 실패';
});
