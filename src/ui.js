import { formatHour } from './util.js';

const $ = (id) => document.getElementById(id);
const KIND_KO = { zone: '거리', food: '먹거리', culture: '문화', public: '공공' };

/** 화면 위 버튼, 안내 문구, 미니맵 */
export class Ui {
  constructor({ world, player, env, input, audio }) {
    Object.assign(this, { world, player, env, input, audio });
    this.toastTimer = 0;
    this.mapAcc = 0;
    this.infoAcc = 1;
    this.map = $('minimap');
    this.mctx = this.map.getContext('2d');

    const tap = (id, fn) => {
      const el = $(id);
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.classList.add('down'); fn(el); });
      const up = () => el.classList.remove('down');
      el.addEventListener('pointerup', up);
      el.addEventListener('pointerleave', up);
      el.addEventListener('pointercancel', up);
    };
    tap('act-jump', () => input.queue.push('jump'));
    tap('act-sit', () => input.queue.push('sit'));
    tap('act-wave', () => input.queue.push('wave'));
    tap('act-dance', () => input.queue.push('dance'));
    tap('act-run', (el) => {
      input.runToggle = !input.runToggle;
      el.setAttribute('aria-pressed', String(input.runToggle));
    });

    $('btn-mute').addEventListener('click', () => this.toggleMute());
    $('btn-places').addEventListener('click', () => this.openSheet('panel-places'));
    $('btn-settings').addEventListener('click', () => this.openSheet('panel-settings'));
    this.map.addEventListener('click', () => this.openSheet('panel-places'));
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { $(b.dataset.close).hidden = true; }));

    $('sel-time').addEventListener('change', (e) => { env.override.time = e.target.value; this.infoAcc = 1; });
    $('sel-weather').addEventListener('change', (e) => { env.override.weather = e.target.value; this.infoAcc = 1; });

    // 거점 목록
    const list = $('places-list');
    const pois = [...world.data.pois].sort((a, b) => (a.kind === 'zone' ? -1 : 0) - (b.kind === 'zone' ? -1 : 0));
    for (const p of pois) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = p.name;
      const s = document.createElement('span');
      s.textContent = KIND_KO[p.kind] || '';
      b.appendChild(s);
      b.addEventListener('click', () => {
        // 거점에서 가장 가까운 길 위, 4m 떨어진 곳에 서서 거점 쪽을 본다
        const r = world.nearestRoad(p.x, p.z);
        const ux = Math.cos(r.dir), uz = Math.sin(r.dir);
        const sx = r.x - ux * 4, sz = r.z - uz * 4;
        player.teleport(sx, sz, Math.atan2(ux, uz));
        this.onTeleport?.();
        $('panel-places').hidden = true;
        this.toast(`${p.name} 근처로 이동했습니다`);
      });
      list.appendChild(b);
    }
  }

  openSheet(id) {
    for (const other of ['panel-places', 'panel-settings']) $(other).hidden = other !== id ? true : !$(id).hidden;
  }

  toggleMute() {
    const m = !this.audio.muted;
    this.audio.setMuted(m);
    const b = $('btn-mute');
    b.setAttribute('aria-pressed', String(m));
    b.textContent = m ? '소리 꺼짐' : '소리 켜짐';
  }

  show() {
    for (const id of ['hud-info', 'hud-right', 'actions', 'credit']) $(id).hidden = false;
    $('joy').hidden = !this.input.isTouch;
    $('keys').hidden = this.input.isTouch;
    if (!this.input.isTouch) setTimeout(() => { $('keys').hidden = true; }, 12000);
  }

  toast(text, ms = 2600) {
    const t = $('toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { t.hidden = true; }, ms);
  }

  update(dt, place) {
    this.infoAcc += dt;
    if (this.infoAcc >= 0.5) {
      this.infoAcc = 0;
      $('place').textContent = place;
      const st = this.env.statusText();
      const clock = st.real || !this.env.override.time ? `${formatHour(this.env.hour)} · ` : '';
      $('status').textContent = `${clock}${st.parts.join(' · ')} · ${st.tail}`;
    }
    this.mapAcc += dt;
    if (this.mapAcc >= 0.08) { this.mapAcc = 0; this.drawMap(); }
  }

  drawMap() {
    const ctx = this.mctx, S = this.map.width, R = 110;      // 반경 110m를 보여 준다
    const k = S / (R * 2), px = this.player.x, pz = this.player.z;
    const X = (x) => (x - px) * k + S / 2, Y = (z) => (z - pz) * k + S / 2;
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#232a3b';
    ctx.fillRect(0, 0, S, S);

    for (const z of this.world.zones) {
      ctx.beginPath();
      z.poly.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))));
      ctx.closePath();
      ctx.fillStyle = z.id === 'sangsang' ? 'rgba(255,180,84,0.55)' : 'rgba(255,140,110,0.3)';
      ctx.fill();
    }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const r of this.world.data.roads) {
      let near = false;
      for (const p of r.pts) if (Math.abs(p[0] - px) < R + 80 && Math.abs(p[1] - pz) < R + 80) { near = true; break; }
      if (!near && r.pts.length < 6) continue;
      ctx.beginPath();
      r.pts.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))));
      ctx.strokeStyle = r.half >= 6 ? '#8d93a3' : '#c9ccd4';
      ctx.lineWidth = Math.max(2, r.half * 2 * k);
      ctx.stroke();
    }
    for (const p of this.world.data.pois) {
      const x = X(p.x), y = Y(p.z);
      if (x < -10 || x > S + 10 || y < -10 || y > S + 10) continue;
      ctx.beginPath(); ctx.arc(x, y, p.kind === 'zone' ? 7 : 5, 0, Math.PI * 2);
      ctx.fillStyle = p.kind === 'zone' ? '#ffb454' : '#6fc3ff';
      ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#141a2a'; ctx.stroke();
    }
    // 내 위치와 보는 방향
    ctx.translate(S / 2, S / 2);
    ctx.rotate(Math.PI - this.player.yaw);
    ctx.beginPath();
    ctx.moveTo(0, -13); ctx.lineTo(9, 10); ctx.lineTo(0, 5); ctx.lineTo(-9, 10); ctx.closePath();
    ctx.fillStyle = '#ff6a3d'; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    ctx.restore();

    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '700 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('북', S / 2, 26);
  }
}
