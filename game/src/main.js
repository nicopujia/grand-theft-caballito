// ---------- game ----------
const $ = id => document.getElementById(id);
const game = { time: 0, vehicles: [], peds: [], trains: [], stars: 0, cool: 0, night: false, paused: true, started: false, _out: {}, keys: {}, uid: 0 };

class GameAudio {
  init() {
    if (this.ctx) return;
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const ctx = this.ctx = new C(), m = this.master = ctx.createGain(); m.gain.value = 0.55; m.connect(ctx.destination);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = this.eng = ctx.createGain();
    o1.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 600; g.gain.value = 0;
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(m); o1.start(); o2.start(); this.o1 = o1; this.o2 = o2; this.ef = f;
    const so = ctx.createOscillator(), sg = this.sir = ctx.createGain(); so.type = 'square'; sg.gain.value = 0; const sf = ctx.createBiquadFilter(); sf.type = 'lowpass'; sf.frequency.value = 2200;
    so.connect(sf); sf.connect(sg); sg.connect(m); so.start(); this.so = so;
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    this.noise = buf;
    const amb = ctx.createBufferSource(), ag = ctx.createGain(); amb.buffer = buf; amb.loop = true; ag.gain.value = 0.18; amb.connect(ag); ag.connect(m); amb.start();
    const ho = [ctx.createOscillator(), ctx.createOscillator()], hg = this.horn = ctx.createGain(); hg.gain.value = 0;
    ho[0].type = ho[1].type = 'square'; ho[0].frequency.value = 415; ho[1].frequency.value = 523; const hf = ctx.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 1800;
    ho.forEach(o => { o.connect(hf); o.start(); }); hf.connect(hg); hg.connect(m);
  }
  burst(gain, freq, dur) {
    if (!this.ctx) return; const ctx = this.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.value = freq; g.gain.setValueAtTime(gain, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(); s.stop(ctx.currentTime + dur);
  }
  crash(impact) { this.burst(Math.min(1.4, impact / 14), 900, 0.5); }
  thud() { this.burst(0.5, 300, 0.25); }
  update(dt) {
    if (!this.ctx) return; const p = game.player, v = p.vehicle, t = this.ctx.currentTime;
    if (v && !game.paused) {
      const sp = Math.abs(v.fwdSpeed()), gear = Math.min(4, Math.floor(sp / 11)), frac = (sp - gear * 11) / 11, rpm = 0.25 + frac * 0.75 * (gear ? 1 : 1.2) + (game.keys.KeyW || game.keys.ArrowUp ? 0.1 : 0);
      const base = v.t.kind === 'bus' ? 30 : 42;
      this.o1.frequency.setTargetAtTime(base + rpm * 90, t, 0.05); this.o2.frequency.setTargetAtTime((base + rpm * 90) / 2, t, 0.05);
      this.ef.frequency.setTargetAtTime(300 + rpm * 900, t, 0.05); this.eng.gain.setTargetAtTime(v.health > 0 ? 0.07 : 0, t, 0.1);
    } else this.eng.gain.setTargetAtTime(0, t, 0.1);
    let nd = 1e9; for (const c of game.vehicles) if (c.siren) nd = Math.min(nd, Math.hypot(c.x - p.x, c.z - p.z));
    this.sir.gain.setTargetAtTime(game.paused ? 0 : 0.06 * clamp(1 - nd / 260, 0, 1), t, 0.1);
    this.so.frequency.setTargetAtTime(700 + 300 * Math.sin(game.time * 2 * Math.PI * 0.9), t, 0.02);
    this.horn.gain.setTargetAtTime(!game.paused && v && game.keys.KeyH ? 0.1 : 0, t, 0.01);
  }
}
game.audio = new GameAudio();

function sidewalkSpot(x, z) {
  const W = game.W, nr = W.nearestRoad(x, z, 250);
  if (!nr) return [x, z];
  const [ax, az, bx, bz] = nr.seg, r = nr.road, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
  const px = ax + (bx - ax) * nr.t, pz = az + (bz - az) * nr.t;
  for (const side of [1, -1]) {
    const o = r.w / 2 + 1.6, sx = px - uz * o * side, sz = pz + ux * o * side;
    if (W.ground(sx, sz) > 0) { const q = W.grid.resolve(sx, sz, 0.45, game._out); if (Math.hypot(q.x - sx, q.z - sz) < 0.3) return [q.x, q.z, Math.atan2(ux, uz)]; }
  }
  return [px, pz, Math.atan2(ux, uz)];
}

function buildSidewalks(W) {
  const paths = [], ends = new Map(), EG = 10;
  for (const r of W.roads) {
    if (r.c < 1 || r.c > 4 || r.pts.length < 2) continue;
    for (const side of [-1, 1]) {
      const off = side * (r.w / 2 + 1.5), P = r.pts, pts = [];
      for (let i = 0; i < P.length; i++) {
        const a = P[Math.max(0, i - 1)], b = P[i], c = P[Math.min(P.length - 1, i + 1)];
        let n1x = 0, n1z = 0, n2x = 0, n2z = 0;
        if (i > 0) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; n1x = -(b[1] - a[1]) / L; n1z = (b[0] - a[0]) / L; }
        if (i < P.length - 1) { const L = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1; n2x = -(c[1] - b[1]) / L; n2z = (c[0] - b[0]) / L; }
        if (i === 0) { n1x = n2x; n1z = n2z; } if (i === P.length - 1) { n2x = n1x; n2z = n1z; }
        let mx = n1x + n2x, mz = n1z + n2z; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
        const sc = 1 / Math.max(0.4, mx * n1x + mz * n1z);
        pts.push([b[0] + mx * off * sc, b[1] + mz * off * sc]);
      }
      const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const len = cum[cum.length - 1]; if (len < 8) continue;
      const path = { pts, cum, len, dirAt(s) { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const L = (cum[i] - cum[i - 1]) || 1; return [(pts[i][0] - pts[i - 1][0]) / L, (pts[i][1] - pts[i - 1][1]) / L]; } };
      paths.push(path);
      for (const end of [0, 1]) { const p = end ? pts[pts.length - 1] : pts[0], k = Math.floor(p[0] / EG) + ',' + Math.floor(p[1] / EG); (ends.get(k) || ends.set(k, []).get(k)).push({ path, end, x: p[0], z: p[1] }); }
    }
  }
  game.paths = paths;
  game.sidewalkLinks = (x, z, not) => {
    const out = [], ci = Math.floor(x / EG), cj = Math.floor(z / EG);
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) for (const e of ends.get(i + ',' + j) || []) if (e.path !== not && Math.hypot(e.x - x, e.z - z) < 8) out.push(e);
    return out;
  };
}

// Dijkstra over the street graph (police ignore one-way rules)
game.route = (x0, z0, x1, z1) => {
  const W = game.W, s = W.nearestNode(x0, z0), t = W.nearestNode(x1, z1); if (!s || !t) return [];
  const dist = new Map([[s, 0]]), prev = new Map(), heap = [[0, s]], done = new Set(); let it = 0;
  const push = (d, n) => { heap.push([d, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length && it++ < 8000) {
    const [d, n] = pop(); if (done.has(n)) continue; done.add(n); if (n === t) break;
    for (const { n: m, len } of n.und) { const nd = d + len; if (nd < (dist.get(m) ?? 1e18)) { dist.set(m, nd); prev.set(m, n); push(nd, m); } }
  }
  const path = []; let c = t; while (c && c !== s) { path.unshift(c); c = prev.get(c); }
  if (!prev.has(t) && t !== s) return [t];
  path.push({ x: x1, z: z1 }); return path;
};

// ---------- dynamic spatial hash ----------
const HC = 20;
function rebuildHash() {
  const h = game.hash = new Map(), add = o => { const k = Math.floor(o.x / HC) + ',' + Math.floor(o.z / HC); (h.get(k) || h.set(k, []).get(k)).push(o); };
  for (const v of game.vehicles) if (!v.dead && v !== game.player.vehicle) add(v);
  if (game.player.vehicle) add(game.player.vehicle);
  for (const p of game.peds) if (!p.dead && p.state !== 'down') add(p);
  if (!game.player.vehicle) add(game.player);
  for (const t of game.trains) for (const c of t.cars) add(c);
}
function near(x, z, r, fn) {
  const ci = Math.floor(x / HC), cj = Math.floor(z / HC), n = Math.ceil(r / HC);
  for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) { const l = game.hash.get(i + ',' + j); if (l) for (const o of l) fn(o); }
}
game.gapAhead = (self, dx, dz, maxD) => {
  let best = 1e9; const rx = -dz, rz = dx, ghost = self.mode === 'rival';
  near(self.x + dx * maxD / 2, self.z + dz * maxD / 2, maxD, o => {
    if (o === self) return;
    if (ghost && (o.mode === 'ai' || o instanceof Ped)) return;
    const ex = o.x - self.x, ez = o.z - self.z, along = ex * dx + ez * dz; if (along <= 0 || along > maxD + 12) return;
    const fx = Math.sin(o.yaw || 0), fz = Math.cos(o.yaw || 0), oL = (o.L || 0.5) / 2, oW = (o.Wd || 0.5) / 2;
    const hwLat = Math.abs(oL * (fx * rx + fz * rz)) + Math.abs(oW * (-fz * rx + fx * rz)), hlAl = Math.abs(oL * (fx * dx + fz * dz)) + Math.abs(oW * (-fz * dx + fx * dz));
    const lat = ex * rx + ez * rz; if (Math.abs(lat) > self.Wd / 2 + hwLat + 0.35) return;
    const gap = along - self.L / 2 - hlAl; if (gap < best) best = gap;
  });
  return best;
};

// ---------- player ----------
// Parody versions of public figures. Looks only: every character plays the same.
const CHARACTERS = [
  { id: 'vecino', name: 'Un vecino', role: 'Laburante de Caballito. No lo conoce nadie, y mejor así.', model: 'male_6', dot: '#c0392b' },
  { id: 'milei', name: 'Javier Milei', role: 'Economista. Presidente electo en 2023.', model: 'male_15', dot: '#6a4bc4' },
  { id: 'cfk', name: 'Cristina Fernández de Kirchner', role: 'Presidenta entre 2007 y 2015.', model: 'female_9', dot: '#2f6fb5' },
  { id: 'macri', name: 'Mauricio Macri', role: 'Presidente entre 2015 y 2019. Antes, jefe de Gobierno porteño.', model: 'male_5', dot: '#f2c400' },
  { id: 'bullrich', name: 'Patricia Bullrich', role: 'Ex ministra de Seguridad de la Nación.', model: 'female_31', dot: '#e0a21b' },
  { id: 'kicillof', name: 'Axel Kicillof', role: 'Gobernador de la Provincia de Buenos Aires desde 2019.', model: 'male_10', dot: '#2f9e8f' },
  { id: 'massa', name: 'Sergio Massa', role: 'Ex ministro de Economía de la Nación.', model: 'doctor_m', dot: '#1f8fd6' },
  { id: 'larreta', name: 'Horacio Rodríguez Larreta', role: 'Jefe de Gobierno porteño entre 2015 y 2023.', model: 'male_32', dot: '#f0c419' },
  { id: 'peron', name: 'Juan Domingo Perón', role: 'Presidente en 1946, 1952 y 1973.', model: 'police_male', dot: '#5d8ac9' },
];
game.char = CHARACTERS[0];
function makePlayer() {
  const m = new Human(game.char.model);
  game.scene.add(m.root);
  return { m, x: 0, z: 0, y: 0, yaw: 0, vx: 0, vz: 0, vy: 0, health: 100, vehicle: null, L: 0.5, Wd: 0.5, stun: 0, speed() { return this.vehicle ? this.vehicle.speed() : Math.hypot(this.vx, this.vz); } };
}
function setCharacter(ch) {
  game.char = ch; const p = game.player; if (!p) return;
  p.m.dispose(game.scene); p.m = new Human(ch.model); game.scene.add(p.m.root);
  p.m.root.position.set(p.x, p.y, p.z); p.m.root.rotation.y = p.yaw; p.m.root.visible = !p.vehicle;
  document.querySelectorAll('#chars button').forEach(b => b.setAttribute('aria-checked', b.dataset.id === ch.id ? 'true' : 'false'));
  $('charname').textContent = ch.name; $('charrole').textContent = ch.role;
}
function buildCharPicker() {
  const box = $('chars');
  for (const ch of CHARACTERS) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.id = ch.id; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false');
    const sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = ch.dot;
    const t = document.createElement('span'); t.textContent = ch.name;
    b.append(sw, t); b.addEventListener('click', () => setCharacter(ch)); box.appendChild(b);
  }
  setCharacter(game.char);
}

// ---------- on-screen controls ----------
const CONTROLS = {
  foot: [['W A S D', 'caminar'], ['Shift', 'correr'], ['Espacio', 'saltar'], ['F', 'subirte o afanar'], ['E', 'aceptar trabajo'], ['Mouse', 'mirar'], ['M', 'mapa'], ['N', 'día o noche'], ['G', 'gráficos'], ['X', 'abandonar misión'], ['Tab', 'ocultar']],
  car: [['W', 'acelerar'], ['S', 'frenar o reversa'], ['A D', 'doblar'], ['Espacio', 'freno de mano'], ['H', 'bocina'], ['F', 'bajarte'], ['T', 'tachero (en taxi)'], ['E', 'aceptar trabajo'], ['C', 'cámara'], ['X', 'abandonar misión'], ['Tab', 'ocultar']],
};
let ctrlMode = '';
function updateControls() {
  const mode = game.player.vehicle ? 'car' : 'foot'; if (mode === ctrlMode) return; ctrlMode = mode;
  $('ctrls').innerHTML = CONTROLS[mode].map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join('');
}
function placePlayer(x, z) {
  const p = game.player, [sx, sz, yaw] = sidewalkSpot(x, z);
  if (p.vehicle) { p.vehicle.mode = 'free'; p.vehicle.driver = false; p.vehicle = null; }
  p.x = sx; p.z = sz; p.y = game.W.ground(sx, sz); p.vx = p.vz = p.vy = 0; p.yaw = (yaw || 0) + Math.PI / 2; p.m.root.visible = true;
  game.cam.yaw = p.yaw;
}

function enterExit() {
  const p = game.player;
  if (p.vehicle) {
    const v = p.vehicle; if (Math.abs(v.fwdSpeed()) > 6) return;
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    let x = v.x + c * (v.t.W / 2 + 0.7), z = v.z - s * (v.t.W / 2 + 0.7);
    const q = game.W.grid.resolve(x, z, 0.35, game._out); x = q.x; z = q.z;
    v.mode = 'free'; v.driver = false; v.siren = false; p.vehicle = null;
    p.x = x; p.z = z; p.y = game.W.ground(x, z); p.yaw = v.yaw; p.m.root.visible = true; p.vx = p.vz = 0;
    return;
  }
  let best = null, bd = 2.2;
  for (const v of game.vehicles) {
    if (v.dead) continue; const dx = p.x - v.x, dz = p.z - v.z; if (dx * dx + dz * dz > 100) continue;
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw), lf = dx * s + dz * c, ll = -dx * c + dz * s;
    const d = Math.hypot(Math.max(0, Math.abs(lf) - v.t.L / 2), Math.max(0, Math.abs(ll) - v.t.W / 2));
    if (d < bd) { bd = d; best = v; }
  }
  if (!best) return;
  const v = best;
  if (v.driver) {
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw), path = nearestPath(v.x, v.z);
    if (path) { const ped = new Ped(game, path.path, path.s, 1); ped.x = v.x + c * (v.t.W / 2 + 0.6); ped.z = v.z - s * (v.t.W / 2 + 0.6); ped.state = 'flee'; game.peds.push(ped); }
    if (v.t.police) addStars(2); else if (nearestPolice() < 70 || Math.random() < 0.25) addStars(1);
  }
  v.mode = 'player'; v.driver = 'player'; v.ai = null; v.siren = false; v.sleep = 0;
  if (v.slot) { v.slot.car = null; v.slot.used = true; v.slot = null; }
  p.vehicle = v; p.m.root.visible = false;
  toast('#vehname', v.name, 3500);
}
function nearestPath(x, z) {
  let best = null, bd = 1e18;
  for (const P of game.paths) {
    const a = P.pts[0]; if (Math.abs(a[0] - x) > P.len + 60 || Math.abs(a[1] - z) > P.len + 60) continue;
    let acc = 0;
    for (let i = 0; i < P.pts.length - 1; i++) {
      const [ax, az] = P.pts[i], [bx, bz] = P.pts[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz, L = Math.sqrt(L2);
      const t = L2 ? clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1) : 0, d = (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2;
      if (d < bd) { bd = d; best = { path: P, s: acc + t * L }; } acc += L;
    }
  }
  return best;
}
function nearestPolice() { let d = 1e9; for (const v of game.vehicles) if (v.mode === 'police') d = Math.min(d, Math.hypot(v.x - game.player.x, v.z - game.player.z)); return d; }
function addStars(n) { if (game.over) return; game.stars = Math.min(5, game.stars + n); game.cool = 0; game.starFlash = 1.2; }

// ---------- spawning ----------
function spawnTick(first) {
  const p = game.player, W = game.W, px = p.x, pz = p.z;
  game.vehicles = game.vehicles.filter(v => {
    const d = Math.hypot(v.x - px, v.z - pz);
    const far = v.mode === 'ai' ? d > 430 : v.mode === 'police' ? (game.stars === 0 && d > 140) || d > 600 : v.mode === 'parked' ? d > 175 : v.mode === 'free' ? d > 320 : false;
    if ((far || v.despawn) && v !== p.vehicle) { v.dispose(); if (v.slot) v.slot.car = null; return false; }
    return true;
  });
  game.peds = game.peds.filter(q => { if (q.dead) return false; if (!q.keep && Math.hypot(q.x - px, q.z - pz) > 210) { q.dispose(); return false; } return true; });
  // parked cars
  for (const s of W.parkSlots) {
    if (s.car || s.used) continue;
    if (Math.abs(s.x - px) > 125 || Math.abs(s.z - pz) > 125) continue;
    const r = rng(s.seed), type = CAR_POOL[Math.floor(r() * CAR_POOL.length)];
    const t = VTYPES[type]; const v = new Vehicle(game, type, s.x, s.z, s.yaw, { color: t.colors[Math.floor(r() * t.colors.length)], mode: 'parked' });
    v.slot = s; s.car = v; v.uid = ++game.uid; game.vehicles.push(v);
  }
  // moving traffic
  const ai = game.vehicles.filter(v => v.mode === 'ai'), want = 64, buses = ai.filter(v => v.t.kind === 'bus').length;
  let tries = 0;
  const cand = W.edges.filter(e => { if (e.r.c > 4 || e.len < 12) return false; const d = Math.hypot((e.a.x + e.b.x) / 2 - px, (e.a.z + e.b.z) / 2 - pz); return d < 390 && d > (first ? 0 : 150); });
  for (let n = ai.length; n < want && tries < 300 && cand.length; tries++) {
    const e = cand[Math.floor(Math.random() * cand.length)];
    const s = Math.random() * e.len, x = e.a.x + e.dx * s, z = e.a.z + e.dz * s, d = Math.hypot(x - px, z - pz);
    if (d > 380 || d < (first ? 25 : 170)) continue;
    const bus = buses < 5 && e.r.c <= 3 && Math.random() < 0.3;
    const type = bus ? 'bus' : pick(CAR_POOL.filter(k => k !== 'bus' && k !== 'police'));
    const lane = Math.floor(Math.random() * e.r.lanes), off = e.r.laneOff(lane);
    const vx = x - e.dz * off, vz = z + e.dx * off;
    let blocked = false; for (const v of game.vehicles) if (Math.hypot(v.x - vx, v.z - vz) < 9) { blocked = true; break; }
    if (blocked) continue;
    const v = new Vehicle(game, type, vx, vz, Math.atan2(e.dx, e.dz), { mode: 'ai' }); v.startAI(e, s, lane); v.uid = ++game.uid; game.vehicles.push(v); n++;
  }
  // police
  const cops = game.vehicles.filter(v => v.mode === 'police');
  const wantCops = game.stars ? Math.min(8, game.stars * 2) : 0;
  for (let n = cops.length, k = 0; n < wantCops && k < 60; k++) {
    const e = W.edges[Math.floor(Math.random() * W.edges.length)]; if (e.r.c > 4) continue;
    const d = Math.hypot(e.a.x - px, e.a.z - pz); if (d < 110 || d > 230) continue;
    const v = new Vehicle(game, 'police', e.a.x, e.a.z, Math.atan2(e.dx, e.dz), { mode: 'police', driver: true }); v.siren = true; v.uid = ++game.uid; game.vehicles.push(v); n++;
  }
  if (!game.stars) for (const v of cops) v.siren = false, v.mode = v.dead ? v.mode : 'free';
  // pedestrians
  const wantPeds = 85; tries = 0;
  for (let n = game.peds.length; n < wantPeds && tries < 4000; tries++) {
    const P = game.paths[Math.floor(Math.random() * game.paths.length)];
    if (Math.abs(P.pts[0][0] - px) > P.len + 180 || Math.abs(P.pts[0][1] - pz) > P.len + 180) continue;
    const s = Math.random() * P.len; let i = 1; while (i < P.cum.length - 1 && P.cum[i] < s) i++;
    const f = (s - P.cum[i - 1]) / Math.max(1e-6, P.cum[i] - P.cum[i - 1]), pt = [lerp(P.pts[i - 1][0], P.pts[i][0], f), lerp(P.pts[i - 1][1], P.pts[i][1], f)], d = Math.hypot(pt[0] - px, pt[1] - pz);
    if (d > 170 || d < (first ? 5 : 70)) continue;
    const q = new Ped(game, P, s, Math.random() < 0.5 ? 1 : -1); game.peds.push(q); n++;
  }
}

// ---------- collisions between moving things ----------
function collisions(dt) {
  const p = game.player, phys = game.vehicles.filter(v => !v.dead && (v.mode === 'player' || v.mode === 'police' || v.mode === 'rival' || (v.mode === 'free' && v.speed() > 0.05)));
  for (const a of phys) {
    near(a.x, a.z, 14, o => {
      if (!(o instanceof Vehicle) || o === a || o.dead) return;
      if ((a.mode === 'rival' && o.mode === 'ai') || (o.mode === 'rival' && a.mode === 'ai')) return;
      const oPhys = o.mode === 'player' || o.mode === 'police' || o.mode === 'rival' || (o.mode === 'free' && o.speed() > 0.05);
      if (oPhys && o.uid < a.uid) return;
      const sa = Math.sin(a.yaw), ca = Math.cos(a.yaw), so = Math.sin(o.yaw), co = Math.cos(o.yaw), ra = a.t.W / 2, ro = o.t.W / 2;
      let pen = 0, nx = 0, nz = 0;
      for (const ca_ of a.circ) for (const cb of o.circ) {
        const dx = a.x + sa * ca_ - (o.x + so * cb), dz = a.z + ca * ca_ - (o.z + co * cb), d = Math.hypot(dx, dz), pn = ra + ro - d;
        if (pn > pen && d > 1e-6) { pen = pn; nx = dx / d; nz = dz / d; }
      }
      if (pen <= 0) return;
      const ma = a.mass, mo = o.mode === 'ai' ? o.mass * 2.5 : o.mass;
      a.x += nx * pen * mo / (ma + mo); a.z += nz * pen * mo / (ma + mo); o.x -= nx * pen * ma / (ma + mo); o.z -= nz * pen * ma / (ma + mo);
      const vr = (a.vx - o.vx) * nx + (a.vz - o.vz) * nz;
      if (vr < 0) {
        const j = -1.3 * vr / (1 / ma + 1 / mo);
        a.vx += nx * j / ma; a.vz += nz * j / ma; o.vx -= nx * j / mo; o.vz -= nz * j / mo;
        a.yawRate += (Math.random() - 0.5) * Math.min(2, -vr * 0.15);
        if (-vr > 3.5) { a.damage(-vr * 1.4, -vr); o.health = Math.max(0, o.health - -vr * 1.4); if (a === p.vehicle || o === p.vehicle) game.audio.crash(-vr); }
        if (-vr > 14 && (a === p.vehicle || o === p.vehicle)) p.health = Math.max(0, p.health - (-vr - 14) * 2.2);
        if (o.mode === 'police' && a === p.vehicle && -vr > 3 && game.time - (game.lastCopHit || 0) > 3) { addStars(1); game.lastCopHit = game.time; }
      }
      if (o.mode === 'ai' || o.mode === 'parked') { if (o.slot) { o.slot.car = null; o.slot.used = true; o.slot = null; } o.mode = 'free'; o.ai = null; o.sync(); }
      o.sync();
    });
  }
  // vehicles hitting people
  for (const v of game.vehicles) {
    if (v.dead || v.mode === 'parked') continue;
    const sp = v.speed(); if (sp < 2.2) continue;
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
    near(v.x, v.z, 12, o => {
      if (!(o instanceof Ped) && o !== p) return; if (o === p && p.vehicle) return;
      const dx = o.x - v.x, dz = o.z - v.z, lf = dx * s + dz * c, ll = -dx * c + dz * s;
      if (Math.abs(lf) > v.t.L / 2 + 0.3 || Math.abs(ll) > v.t.W / 2 + 0.3) return;
      if (o === p) {
        if (p.stun > 0) return;
        p.health = Math.max(0, p.health - sp * 3.2); p.vx = v.vx * 0.9 + (dx / (Math.hypot(dx, dz) || 1)) * 3; p.vz = v.vz * 0.9 + (dz / (Math.hypot(dx, dz) || 1)) * 3; p.vy = 4; p.stun = 2.6; game.audio.thud();
      } else {
        o.knock(v.vx * 0.85 + (dx / (Math.hypot(dx, dz) || 1)) * 2, v.vz * 0.85 + (dz / (Math.hypot(dx, dz) || 1)) * 2);
        if (v === p.vehicle) { addStars(1); near(o.x, o.z, 25, q => { if (q instanceof Ped) q.scare(o.x, o.z); }); }
      }
    });
    if (v === p.vehicle && sp > 9) near(v.x + s * 8, v.z + c * 8, 10, o => { if (o instanceof Ped && Math.hypot(o.x - v.x, o.z - v.z) < 10) o.scare(v.x, v.z); });
  }
  // player on foot blocked by vehicles
  if (!p.vehicle) {
    for (const v of game.vehicles) {
      if (v.dead) continue; const dx = p.x - v.x, dz = p.z - v.z; if (dx * dx + dz * dz > 80) continue;
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw), lf = dx * s + dz * c, ll = -dx * c + dz * s, hl = v.t.L / 2 + 0.3, hw = v.t.W / 2 + 0.3;
      if (Math.abs(lf) < hl && Math.abs(ll) < hw) {
        const pf = hl - Math.abs(lf), pl = hw - Math.abs(ll);
        if (pf < pl) { const k = Math.sign(lf) * pf; p.x += s * k; p.z += c * k; } else { const k = Math.sign(ll) * pl; p.x += -c * k; p.z += s * k; }
      }
    }
  }
  // trains
  for (const t of game.trains) for (const c of t.cars) {
    const s = Math.sin(c.yaw), co = Math.cos(c.yaw), tvx = s * t.v * t.dir, tvz = co * t.v * t.dir;
    near(c.x, c.z, 20, o => {
      if (o.kind === 'train' || o.dead) return; if (o === p && p.vehicle) return;
      const dx = o.x - c.x, dz = o.z - c.z, lf = dx * s + dz * co, ll = -dx * co + dz * s, hw = 1.6 + (o.t ? o.t.W / 2 : 0.3), hl = c.L / 2 + (o.t ? o.t.L / 2 : 0.3);
      if (Math.abs(lf) > hl || Math.abs(ll) > hw) return;
      const k = Math.sign(ll || 1) * (hw - Math.abs(ll)); o.x += -co * k; o.z += s * k;
      if (t.v > 2) {
        if (o instanceof Vehicle) { o.vx = tvx * 1.1 - co * Math.sign(ll) * 6; o.vz = tvz * 1.1 + s * Math.sign(ll) * 6; o.health = Math.max(0, o.health - t.v * 4); if (o.mode === 'ai' || o.mode === 'parked') { o.mode = 'free'; o.ai = null; if (o.slot) { o.slot.used = true; o.slot.car = null; o.slot = null; } } if (o === p.vehicle) { game.audio.crash(20); p.health = Math.max(0, p.health - t.v * 3); } }
        else if (o === p) { p.health = 0; game.audio.thud(); }
        else if (o instanceof Ped) o.knock(tvx - co * Math.sign(ll) * 4, tvz + s * Math.sign(ll) * 4);
      }
    });
  }
}

// ---------- player update ----------
function updatePlayer(dt) {
  const p = game.player, k = game.keys, W = game.W;
  const f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0), st = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
  if (p.vehicle) {
    const v = p.vehicle;
    for (let i = 0; i < 2; i++) v.drive(dt / 2, f, st, !!k.Space);
    v.braking = f < 0 && v.fwdSpeed() > 1;
    p.x = v.x; p.z = v.z; p.y = v.y; p.yaw = v.yaw;
    if (v.health <= 0 && !v.smoked) { v.smoked = true; toast('#help', 'Fundiste el motor. Apretá <kbd>F</kbd> para bajarte y conseguite otro.', 4000); }
    return;
  }
  if (p.stun > 0) {
    p.stun -= dt; p.vy -= 18 * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
    const gy = W.ground(p.x, p.z); if (p.y < gy) { p.y = gy; p.vy = 0; p.vx *= Math.exp(-5 * dt); p.vz *= Math.exp(-5 * dt); }
    p.m.play(p.stun > 0.55 ? 'Death_D' : 'LayToIdle', 0.12, true); p.m.update(dt, 0);
  } else {
    const cy = game.cam.yaw, fx = Math.sin(cy), fz = Math.cos(cy), rx = -Math.cos(cy), rz = Math.sin(cy);
    let mx = fx * f + rx * st, mz = fz * f + rz * st; const ml = Math.hypot(mx, mz);
    const spd = k.ShiftLeft || k.ShiftRight ? 7.2 : 3.6;
    if (ml > 0) { mx /= ml; mz /= ml; p.yaw += angDiff(p.yaw, Math.atan2(mx, mz)) * (1 - Math.exp(-12 * dt)); }
    p.vx = lerp(p.vx, mx * spd, 1 - Math.exp(-10 * dt)); p.vz = lerp(p.vz, mz * spd, 1 - Math.exp(-10 * dt));
    p.x += p.vx * dt; p.z += p.vz * dt;
    const gy = W.ground(p.x, p.z);
    if (k.Space && p.y <= gy + 0.02) p.vy = 5.2;
    p.vy -= 18 * dt; p.y += p.vy * dt; if (p.y < gy) { p.y = gy; p.vy = 0; }
    if (p.y > gy + 0.25) { p.m.play('Jump_air', 0.15); p.m.update(dt, 0); } else animPerson(p.m, Math.hypot(p.vx, p.vz), dt);
  }
  const q = W.grid.resolve(p.x, p.z, 0.33, game._out); p.x = q.x; p.z = q.z;
  p.x = clamp(p.x, W.minX + 20, W.maxX - 20); p.z = clamp(p.z, W.minZ + 20, W.maxZ - 20);
  p.m.root.position.set(p.x, p.y, p.z); p.m.root.rotation.y = p.yaw;
}

// ---------- camera ----------
function updateCamera(dt) {
  const c = game.cam, p = game.player, v = p.vehicle, cam = game.camera;
  const tx = p.x, tz = p.z, ty = p.y + (v ? (v.t.kind === 'bus' ? 3.2 : 1.7) : 1.55);
  let dist = (v ? (v.t.kind === 'bus' ? 15 : 8) : 4.6) * c.zoom;
  if (v) {
    const sp = v.fwdSpeed();
    if (game.time - c.lastMouse > 1.3 && Math.abs(sp) > 1.5) { c.yaw += angDiff(c.yaw, v.yaw + (sp < -1.5 ? Math.PI : 0)) * (1 - Math.exp(-3 * dt)); c.pitch = lerp(c.pitch, 0.2, 1 - Math.exp(-2 * dt)); }
    dist += Math.min(4, Math.abs(sp) * 0.08);
  }
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), cp = Math.cos(c.pitch), sp_ = Math.sin(c.pitch);
  let cx = tx - fx * dist * cp, cz = tz - fz * dist * cp, cy = ty + dist * sp_;
  const t = game.W.grid.ray(tx, tz, cx, cz, ty, cy);
  if (t < 1) { const tt = Math.max(0.12, t - 0.06); cx = lerp(tx, cx, tt); cz = lerp(tz, cz, tt); cy = lerp(ty, cy, tt); }
  c.d = c.d == null ? 1 : c.d;
  cam.position.set(cx, Math.max(cy, game.W.ground(cx, cz) + 0.4), cz);
  cam.lookAt(tx, ty, tz);
  const fov = 62 + (v ? Math.min(14, Math.abs(v.fwdSpeed()) * 0.35) : 0);
  if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = lerp(cam.fov, fov, 1 - Math.exp(-4 * dt)); cam.updateProjectionMatrix(); }
}

// ---------- HUD ----------
const toasts = {};
function toast(sel, html, ms) {
  const el = document.querySelector(sel); if (!el) return; el.innerHTML = html; el.classList.add('show');
  clearTimeout(toasts[sel]); toasts[sel] = setTimeout(() => el.classList.remove('show'), ms);
}
let lastStreet = '', lastBarrio = '', hudT = 0;
function updateHUD(dt) {
  const p = game.player, W = game.W;
  hudT -= dt;
  if (hudT <= 0) {
    hudT = 0.4;
    const nr = W.nearestRoad(p.x, p.z, 22), name = nr ? nr.road.name : '', barrio = W.barrioAt(p.x, p.z);
    if ((name && name !== lastStreet) || (barrio && barrio !== lastBarrio)) {
      if (name) lastStreet = name; if (barrio) lastBarrio = barrio;
      toast('#place', `<b>${lastStreet || ''}</b><span>${barrio || ''}</span>`, 4200);
    }
    // context help
    if (!p.vehicle && !game.over) {
      let near_ = null, bd = 2.2;
      for (const v of game.vehicles) { if (v.dead) continue; const d = Math.hypot(v.x - p.x, v.z - p.z) - v.t.L / 2; if (d < bd) { bd = d; near_ = v; } }
      const h = $('help');
      if (near_ && !game.helpLock) { h.innerHTML = near_.driver ? `Apretá <kbd>F</kbd> para afanarte ${near_.nameEl}` : `Apretá <kbd>F</kbd> para subirte ${near_.nameEl.replace(/^el /, 'al ')}`; h.classList.add('show'); game.helpCar = true; }
      else if (game.helpCar) { h.classList.remove('show'); game.helpCar = false; }
    } else if (game.helpCar) { $('help').classList.remove('show'); game.helpCar = false; }
  }
  $('hp').style.width = p.health + '%';
  $('hp').style.background = p.health > 35 ? 'var(--hp)' : 'var(--hp-low)';
  const v = p.vehicle;
  $('speed').classList.toggle('show', !!v);
  if (v) { $('kmh').textContent = Math.round(Math.abs(v.fwdSpeed()) * 3.6); $('carhp').style.width = v.health + '%'; }
  const stars = $('stars').children, blink = game.stars && game.cool > 0.5 && (game.time * 3 | 0) % 2;
  for (let i = 0; i < 5; i++) stars[i].classList.toggle('on', i < game.stars && !blink);
  $('stars').classList.toggle('active', game.stars > 0);
  updateControls();
  drawMinimap();
}
function drawMinimap() {
  const cv = $('mm'), g = cv.getContext('2d'), S = cv.width, M = game.W.mapCanvas, p = game.player, c = game.cam;
  const zoom = (p.vehicle ? lerp(0.85, 0.5, clamp(p.vehicle.speed() / 30, 0, 1)) : 1.0) * (S / 220);
  g.save(); g.clearRect(0, 0, S, S);
  g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, 7); g.clip();
  g.fillStyle = '#2b3036'; g.fillRect(0, 0, S, S);
  g.translate(S / 2, S / 2); g.rotate(Math.PI + c.yaw); g.scale(zoom / M.S, zoom / M.S);
  g.drawImage(M.c, -M.X(p.x), -M.Z(p.z));
  const gps = game.ms && game.ms.gps;
  if (gps && gps.nodes.length) {
    g.strokeStyle = '#c66bff'; g.lineWidth = 7 * M.S / zoom * (S / 220) * 0.9; g.lineJoin = g.lineCap = 'round'; g.beginPath(); g.moveTo(M.X(p.x) - M.X(p.x), M.Z(p.z) - M.Z(p.z));
    for (const nd of gps.nodes) g.lineTo(M.X(nd.x) - M.X(p.x), M.Z(nd.z) - M.Z(p.z)); g.lineTo(M.X(gps.x) - M.X(p.x), M.Z(gps.z) - M.Z(p.z)); g.stroke();
  }
  g.restore();
  const th = Math.PI + c.yaw, cs = Math.cos(th), sn = Math.sin(th);
  const toScreen = (x, z) => { const dx = (x - p.x) * zoom, dz = (z - p.z) * zoom; return [S / 2 + dx * cs - dz * sn, S / 2 + dx * sn + dz * cs]; };
  for (const b of (game.ms && game.ms.blips) || []) {
    let [sx, sy] = toScreen(b.x, b.z); const dx = sx - S / 2, dy = sy - S / 2, d = Math.hypot(dx, dy), R = S / 2 - 12; if (d > R) { sx = S / 2 + dx / d * R; sy = S / 2 + dy / d * R; }
    const k = S / 220; g.fillStyle = b.color; g.strokeStyle = '#111'; g.lineWidth = 2; g.beginPath(); g.arc(sx, sy, 8 * k, 0, 7); g.fill(); g.stroke();
    if (b.label) { g.fillStyle = '#111'; g.font = `700 ${12 * k}px "Barlow Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(b.label, sx, sy + 1); }
  }
  for (const v of game.vehicles) {
    if (v.mode === 'rival') { const [sx, sy] = toScreen(v.x, v.z); g.fillStyle = '#fff'; g.strokeStyle = '#e23b3b'; g.lineWidth = 3; g.beginPath(); g.arc(sx, sy, 5 * S / 220, 0, 7); g.fill(); g.stroke(); continue; }
    if (v.mode !== 'police') continue; let [sx, sy] = toScreen(v.x, v.z);
    const dx = sx - S / 2, dy = sy - S / 2, d = Math.hypot(dx, dy), R = S / 2 - 10; if (d > R) { sx = S / 2 + dx / d * R; sy = S / 2 + dy / d * R; }
    g.fillStyle = (game.time * 4 | 0) % 2 ? '#ff3b30' : '#3d7bff'; g.beginPath(); g.arc(sx, sy, 5 * S / 220, 0, 7); g.fill();
  }
  // player arrow
  const vx = Math.sin(p.yaw), vz = Math.cos(p.yaw), ax = vx * cs - vz * sn, ay = vx * sn + vz * cs, ang = Math.atan2(ay, ax);
  g.save(); g.translate(S / 2, S / 2); g.rotate(ang + Math.PI / 2); g.scale(S / 220, S / 220);
  g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -9); g.lineTo(7, 7); g.lineTo(0, 3); g.lineTo(-7, 7); g.closePath(); g.stroke(); g.fill(); g.restore();
  // north marker
  const nx = 0 * cs - (-1) * sn, ny = 0 * sn + (-1) * cs, R = S / 2 - 14 * S / 220;
  g.fillStyle = '#e8e2d0'; g.font = `700 ${13 * S / 220}px "Barlow Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', S / 2 + nx * R, S / 2 + ny * R);
  g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 4; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, 7); g.stroke();
}
function drawBigMap() {
  const cv = $('bigmap'), r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = r.width * dpr; cv.height = r.height * dpr;
  const g = cv.getContext('2d'), M = game.W.mapCanvas, sc = Math.min(cv.width / M.c.width, cv.height / M.c.height) * 0.94;
  const ox = (cv.width - M.c.width * sc) / 2, oy = (cv.height - M.c.height * sc) / 2;
  g.fillStyle = '#1d2126'; g.fillRect(0, 0, cv.width, cv.height);
  g.drawImage(M.c, ox, oy, M.c.width * sc, M.c.height * sc);
  const P = (x, z) => [ox + M.X(x) * sc, oy + M.Z(z) * sc];
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const b of game.W.barrios) {
    let cx = 0, cz = 0; b.pts.forEach(q => { cx += q[0]; cz += q[1]; }); cx /= b.pts.length; cz /= b.pts.length;
    cx = clamp(cx, game.W.minX + 150, game.W.maxX - 150); cz = clamp(cz, game.W.minZ + 120, game.W.maxZ - 120);
    const [sx, sy] = P(cx, cz); g.font = `600 ${(b.n === 'Caballito' ? 30 : 18) * dpr}px Anton, sans-serif`; g.fillStyle = b.n === 'Caballito' ? 'rgba(255,214,102,0.55)' : 'rgba(255,255,255,0.28)'; g.fillText(b.n.toUpperCase(), sx, sy);
  }
  g.font = `600 ${12 * dpr}px "Barlow Condensed", sans-serif`;
  for (const l of game.W.city.labels) {
    const [sx, sy] = P(l.x, -l.y);
    g.fillStyle = l.k === 'station' ? '#ffd666' : '#bfe3b4';
    if (l.k === 'station') { g.beginPath(); g.arc(sx, sy, 4 * dpr, 0, 7); g.fill(); g.fillText(l.t, sx, sy - 12 * dpr); }
    else g.fillText(l.t, sx, sy);
  }
  for (const v of game.vehicles) if (v.mode === 'police') { const [sx, sy] = P(v.x, v.z); g.fillStyle = '#ff3b30'; g.beginPath(); g.arc(sx, sy, 4 * dpr, 0, 7); g.fill(); }
  const ms = game.ms;
  for (const mk of ms.markers) { const [sx, sy] = P(mk.x, mk.z); g.fillStyle = '#' + mk.b.g.children[1].material.color.getHexString(); g.beginPath(); g.arc(sx, sy, 9 * dpr, 0, 7); g.fill(); g.fillStyle = '#111'; g.font = `700 ${13 * dpr}px "Barlow Condensed", sans-serif`; g.fillText(mk.label, sx, sy + 1); g.fillStyle = '#fff'; g.fillText(mk.title + ' · ' + mk.place, sx, sy - 16 * dpr); }
  if (ms.gps) { const [sx, sy] = P(ms.gps.x, ms.gps.z); g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(sx, sy, 7 * dpr, 0, 7); g.fill(); }
  g.textAlign = 'left'; g.fillStyle = '#f4efe2'; g.font = `600 ${16 * dpr}px "Barlow Condensed", sans-serif`;
  g.fillText(`Plata: ${pesos(ms.money)}   ·   Figuritas: ${ms.figus.size}/30   ·   Récord de picada: ${ms.best == null ? 'sin correr' : ms.best.toFixed(1) + ' s'}   ·   Taxi: subite a uno y apretá T`, 20 * dpr, 28 * dpr);
  const p = game.player, [sx, sy] = P(p.x, p.z);
  g.save(); g.translate(sx, sy); g.rotate(Math.atan2(Math.cos(p.yaw), Math.sin(p.yaw)) + Math.PI / 2); g.scale(dpr * 1.3, dpr * 1.3);
  g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -9); g.lineTo(7, 7); g.lineTo(0, 3); g.lineTo(-7, 7); g.closePath(); g.stroke(); g.fill(); g.restore();
}

// ---------- day / night ----------
function setNight(on) {
  game.night = on; const L = game.lights, su = L.sky.material.uniforms;
  // sun direction: high in the north-west by day, below the horizon at night
  const elev = on ? -6 : 38, az = 240, phi = T.MathUtils.degToRad(90 - elev), th = T.MathUtils.degToRad(az);
  const dir = new T.Vector3().setFromSphericalCoords(1, phi, th);
  su.sunPosition.value.copy(dir); L.sunDir = on ? new T.Vector3(0.3, 1, 0.2).normalize() : dir.clone();
  game.scene.environment = on ? L.envNight : L.envDay;
  game.scene.environmentIntensity = on ? 0.18 : 0.75;
  game.scene.fog.color.set(on ? '#0b0f1a' : '#a9bfd3'); game.scene.fog.density = on ? 0.0014 : 0.0011;
  L.sun.intensity = on ? 0.25 : 3.2; L.sun.color.set(on ? '#7f95e0' : '#fff1dc');
  L.hemi.intensity = on ? 0.55 : 0.35; L.hemi.color.set(on ? '#5d6ea8' : '#cfe3ff'); L.hemi.groundColor.set(on ? '#a8743c' : '#7a6a55');
  game.W.bMat.emissiveIntensity = on ? 1.3 : 0;
  for (const s of game.W.signMats || []) s.emissiveIntensity = on ? 0.9 : 0;
  game.W.lampHeadMat.color.set(on ? '#fff0c8' : '#77797b');
  for (const m of game.W.pools) m.visible = on;
  L.head.intensity = on ? 900 : 0;
  game.renderer.toneMappingExposure = on ? 0.9 : 0.62;
  game.post.bloom.strength = on ? 0.42 : 0.15; game.post.bloom.threshold = on ? 0.72 : 0.92;
}
// quality presets: alta (AO, bloom, SMAA), media (bloom, SMAA), baja (no post, lower resolution)
function setQuality(q, silent) {
  game.quality = q; store.set('quality', q);
  const r = game.renderer, P = game.post, dpr = devicePixelRatio || 1;
  r.setPixelRatio(q === 'alta' ? Math.min(1.5, dpr) : q === 'media' ? Math.min(1.25, dpr) : Math.min(0.85, dpr));
  r.shadowMap.enabled = q !== 'baja';
  P.gtao.enabled = q === 'alta'; P.bloom.enabled = q !== 'baja'; P.smaa.enabled = q !== 'baja';
  if (game.lights) game.lights.sun.shadow.mapSize.set(q === 'alta' ? 2048 : 1024, q === 'alta' ? 2048 : 1024);
  resize();
  if (!silent) toast('#help', `Gráficos: ${q}. Apretá <kbd>G</kbd> para cambiar.`, 2500);
}
// ---------- wanted level, busted, wasted ----------
function updateWanted(dt) {
  const p = game.player;
  if (game.stars > 0) {
    let seen = false, close = false;
    for (const v of game.vehicles) {
      if (v.mode !== 'police') continue; const d = Math.hypot(v.x - p.x, v.z - p.z);
      if (d < 75 && game.W.grid.ray(v.x, v.z, p.x, p.z, 1.4, 1.4) >= 1) seen = true;
      if (d < 7.5) close = true;
    }
    if (seen) game.cool = 0; else { game.cool += dt; if (game.cool > 13) { game.stars--; game.cool = 0.6; if (!game.stars) toast('#help', 'Perdiste a la cana.', 2500); } }
    if (close && p.speed() < 2.2) { game.bust = (game.bust || 0) + dt; if (game.bust > 2.2) gameOver('busted'); } else game.bust = 0;
  }
  if (p.health <= 0) gameOver('wasted');
}
function gameOver(kind) {
  if (game.over) return;
  game.over = { word: kind, t: 0 }; $('over').textContent = kind === 'wasted' ? 'PALMASTE' : 'EN CANA'; $('over').className = 'show ' + kind;
}
function updateOver(dt) {
  const o = game.over; o.t += dt;
  if (o.t > 3.6) {
    const p = game.player;
    for (const v of game.vehicles) if (v.mode === 'police') { v.dispose(); }
    game.vehicles = game.vehicles.filter(v => !v.dead);
    game.stars = 0; game.cool = 0; game.bust = 0; p.health = 100; p.stun = 0;
    if (o.word === 'wasted') { placePlayer(627, -751); toast('#help', 'Hospital Durand. Los médicos te emparcharon.', 4000); }
    else { placePlayer(-764, 419); toast('#help', 'Comisaría Comunal 6. Te largaron con una advertencia.', 4000); }
    $('over').className = ''; game.over = null;
  }
}

// ---------- main loop ----------
let spawnT = 0, sigT = 0, last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(0.1, (now - last) / 1000); last = now;
  if (!game.paused) {
    acc += real; const step = 1 / 60; let n = 0;
    while (acc >= step && n < 4) { update(step); acc -= step; n++; }
    if (n === 4) acc = 0;
  }
  game.audio.update(real);
  // drop the graphics preset if this machine cannot hold a smooth frame rate
  if (game.started && !game.paused) {
    const f = game.fps || (game.fps = { n: 0, t: 0, checks: 0 }); f.n++; f.t += real;
    if (f.t > 4) {
      const fps = f.n / f.t; f.n = 0; f.t = 0; f.checks++;
      if (f.checks > 1 && !game.qualityLocked) {
        if (game.quality === 'alta' && fps < 34) setQuality('media');
        else if (game.quality === 'media' && fps < 26) setQuality('baja');
      }
    }
  }
  if (!game.started && game.player) {
    // character preview: orbit the player and push the picture right, clear of the menu
    game.cam.yaw += real * 0.35; updateCamera(0.016); game.player.m.root.rotation.y = game.player.yaw; animPerson(game.player.m, 0, real);
    const w = innerWidth, h = innerHeight, shift = w > 760 ? Math.min(w * 0.24, (Math.min(560, w) - w * 0.5) + w * 0.25) : 0;
    if (shift > 0) game.camera.setViewOffset(w, h, -shift, 0, w, h); else game.camera.clearViewOffset();
  }
  render();
}
function update(dt) {
  game.time += dt;
  if (game.over) updateOver(dt);
  spawnT -= dt; if (spawnT <= 0) { spawnT = 0.5; spawnTick(false); }
  sigT -= dt; if (sigT <= 0) { sigT = 0.25; game.W.updateSignals(game.time); }
  rebuildHash();
  if (!game.over || game.over.t < 1) updatePlayer(dt);
  for (const v of game.vehicles) {
    if (v.dead || v === game.player.vehicle) continue;
    if (v.mode === 'ai') v.aiStep(dt, game);
    else if (v.mode === 'police') { if (game.stars) v.policeStep(dt, game); else v.drive(dt, 0, 0, true); }
    else if (v.mode === 'rival') v.rivalStep(dt);
    else if (v.mode === 'free') { if (v.speed() > 0.05 || Math.abs(v.yawRate) > 0.01) v.drive(dt, 0, 0, false); }
  }
  for (const q of game.peds) q.update(dt);
  for (const t of game.trains) t.update(dt);
  collisions(dt);
  for (const v of game.vehicles) if (!v.dead) v.sync();
  updateWanted(dt);
  missionsUpdate(dt);
  updateCamera(dt);
  updateHUD(dt);
  const L = game.lights, p = game.player;
  const sd = L.sunDir || new T.Vector3(-0.4, 0.75, -0.5); L.sun.position.set(p.x + sd.x * 400, sd.y * 400, p.z + sd.z * 400); L.sun.target.position.set(p.x, 0, p.z); L.sun.target.updateMatrixWorld();
  if (game.W.waterNormals) { game.W.waterNormals.offset.x += dt * 0.004; game.W.waterNormals.offset.y += dt * 0.002; }
  const hv = p.vehicle;
  if (hv && game.night) { const s = Math.sin(hv.yaw), c = Math.cos(hv.yaw); L.head.position.set(hv.x + s * hv.t.L / 2, hv.y + 0.9, hv.z + c * hv.t.L / 2); L.head.target.position.set(hv.x + s * 30, 0, hv.z + c * 30); L.head.target.updateMatrixWorld(); L.head.visible = true; }
  else L.head.visible = false;
}
function render() { if (game.quality === 'baja') game.renderer.render(game.scene, game.camera); else game.post.composer.render(); }

// ---------- input ----------
function setupInput() {
  const cv = game.renderer.domElement, c = game.cam;
  addEventListener('keydown', e => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    if (e.repeat) return; game.keys[e.code] = true;
    if (!game.started) return;
    if (e.code === 'KeyM') { toggleMap(); return; }
    if (!game.paused && onMissionKey(e.code)) return;
    if (e.code === 'Tab') { e.preventDefault(); $('ctrls').classList.toggle('hide'); return; }
    if (game.paused) return;
    if (e.code === 'KeyF' || e.code === 'Enter') enterExit();
    if (e.code === 'KeyN') setNight(!game.night);
    if (e.code === 'KeyG') game.qualityLocked = true, setQuality(game.quality === 'alta' ? 'media' : game.quality === 'media' ? 'baja' : 'alta');
    if (e.code === 'KeyC') c.zoom = c.zoom > 1.3 ? 0.8 : c.zoom + 0.35;
    if (e.code === 'KeyH' && game.player.vehicle) near(game.player.x, game.player.z, 30, o => { if (o instanceof Ped) o.scare(game.player.x, game.player.z); });
  });
  addEventListener('keyup', e => { game.keys[e.code] = false; });
  addEventListener('blur', () => { game.keys = {}; });
  let drag = false, lx = 0, ly = 0;
  cv.addEventListener('mousedown', e => {
    if (!game.started || $('mapwrap').classList.contains('show')) return;
    if (document.pointerLockElement !== cv && cv.requestPointerLock) { try { const r = cv.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (_) {} }
    drag = true; lx = e.clientX; ly = e.clientY;
  });
  addEventListener('mouseup', () => { drag = false; });
  addEventListener('mousemove', e => {
    if (!game.started || game.paused) return;
    let dx = 0, dy = 0;
    if (document.pointerLockElement === cv) { dx = e.movementX; dy = e.movementY; }
    else if (drag) { dx = e.clientX - lx; dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; }
    else return;
    c.yaw -= dx * 0.0028; c.pitch = clamp(c.pitch + dy * 0.0022, -0.15, 1.2); c.lastMouse = game.time;
  });
  cv.addEventListener('wheel', e => { c.zoom = clamp(c.zoom + Math.sign(e.deltaY) * 0.12, 0.6, 2.4); }, { passive: true });
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== cv && game.started && !$('mapwrap').classList.contains('show')) { /* keep playing; pointer lock is optional */ } });
  addEventListener('resize', resize);
  $('mapwrap').addEventListener('click', () => toggleMap());
}
function toggleMap() {
  const w = $('mapwrap'), show = !w.classList.contains('show');
  w.classList.toggle('show', show); game.paused = show || !game.started;
  if (show) { if (document.exitPointerLock) document.exitPointerLock(); drawBigMap(); }
}
function resize() {
  const r = game.renderer, c = game.camera; if (!r || !c) return; r.setSize(innerWidth, innerHeight); c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix();
  if (game.post) { game.post.composer.setPixelRatio(r.getPixelRatio()); game.post.composer.setSize(innerWidth, innerHeight); }
  const mm = $('mm'), d = Math.min(2, devicePixelRatio || 1), css = mm.getBoundingClientRect().width || 220; mm.width = mm.height = Math.round(css * d);
}

// ---------- boot ----------
async function boot() {
  const bar = $('bar'), msg = $('loadmsg');
  const progress = (f, t) => { bar.style.width = Math.round(f * 100) + '%'; if (t) msg.textContent = t; };
  const tc = document.createElement('canvas');
  if (!(tc.getContext('webgl2') || tc.getContext('webgl'))) { msg.textContent = 'Este navegador tiene WebGL apagado, así que no se puede dibujar la ciudad.'; return; }
  const renderer = game.renderer = new T.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1)); renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.62;
  $('stage').appendChild(renderer.domElement);
  const scene = game.scene = new T.Scene(); scene.fog = new T.FogExp2('#a9bfd3', 0.0011);
  const camera = game.camera = new T.PerspectiveCamera(62, innerWidth / innerHeight, 0.3, 1600);
  game.cam = { yaw: 0, pitch: 0.28, zoom: 1, lastMouse: -10 };
  const hemi = new T.HemisphereLight('#cfe3ff', '#7a6a55', 0.35); scene.add(hemi);
  // Southern hemisphere: the afternoon sun sits in the north-west
  const sun = new T.DirectionalLight('#fff1dc', 3.2); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = -110; sc.right = 110; sc.top = 110; sc.bottom = -110; sc.near = 50; sc.far = 800;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.35; scene.add(sun, sun.target);
  const sky = new Sky(); sky.scale.setScalar(4000); sky.frustumCulled = false; scene.add(sky);
  const su = sky.material.uniforms; su.turbidity.value = 2.6; su.rayleigh.value = 2.4; su.mieCoefficient.value = 0.003; su.mieDirectionalG.value = 0.82;
  const head = new T.SpotLight('#fff1d0', 0, 70, 0.55, 0.6, 1.6); scene.add(head, head.target);
  game.lights = { hemi, sun, sky, head, pmrem: new T.PMREMGenerator(renderer) };
  // post-processing: ambient occlusion, bloom, tone mapping, anti-aliasing
  const composer = new EffectComposer(renderer);
  const gtao = new GTAOPass(scene, camera, innerWidth, innerHeight); gtao.updateGtaoMaterial({ radius: 1.4, distanceExponent: 1.4, thickness: 1.2, scale: 1.1 }); gtao.blendIntensity = 0.9;
  // leaf cards and see-through markers must not darken what is behind them
  const ovis = gtao.overrideVisibility.bind(gtao);
  gtao.overrideVisibility = function () { ovis(); this.scene.traverse(o => { if (o.userData.noAO) o.visible = false; }); };
  const bloom = new UnrealBloomPass(new T.Vector2(innerWidth, innerHeight), 0.18, 0.45, 0.92);
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(gtao); composer.addPass(bloom); composer.addPass(new OutputPass());
  const smaa = new SMAAPass(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio()); composer.addPass(smaa);
  game.post = { composer, gtao, bloom, smaa };
  setQuality(store.get('quality', 'alta'), true);

  // ---- photo textures (Poly Haven, ambientCG, CC0) and scanned people (Mesh2Motion, CC0)
  progress(0.01, 'Bajando texturas y personas');
  const HDRN = ['wide_street_02', 'hansaplatz'];
  const TEXN = ['asphalt_01_diff', 'asphalt_01_nor', 'asphalt_01_rough', 'grass_diff', 'grass_nor', 'bark_platanus_diff', 'bark_platanus_nor', 'bark_platanus_rough', 'waternormals'];
  const IMGN = { stucco: 'white_stucco_diff', beige: 'beige_wall_001_diff', grey: 'grey_plaster_02_diff', brick: 'red_brick_diff', brickOld: 'brick_wall_005_diff', concrete: 'concrete_wall_008_diff' };
  const ASSETS = { tex: {}, img: {} };
  try {
    const tl = new T.TextureLoader(), il = new T.ImageLoader();
    await Promise.all([
      ...TEXN.map(n => tl.loadAsync(`assets/tex/${n}.jpg`).then(t => { if (/diff/.test(n)) t.colorSpace = T.SRGBColorSpace; ASSETS.tex[n] = t; })),
      ...Object.entries(IMGN).map(([k, n]) => il.loadAsync(`assets/tex/${n}.jpg`).then(img => { ASSETS.img[k] = img; })),
      ...HDRN.map(n => new RGBELoader().loadAsync(`assets/tex/${n}.hdr`).then(t => { t.mapping = T.EquirectangularReflectionMapping; ASSETS.tex[n] = t; })),
      loadPeople(new GLTFLoader(), [...new Set([...PEOPLE.PED_POOL, ...CHARACTERS.map(c => c.model)])], f => progress(0.01 + f * 0.04, 'Bajando personas')),
    ]);
  } catch (e) { msg.textContent = 'No se bajaron las texturas o los personajes. Recargá la página para probar de nuevo. (' + (e.message || e) + ')'; return; }
  progress(0.02, 'Bajando Caballito (5 MB)');
  let city, bin;
  try {
    [city, bin] = await Promise.all([fetch('city.json').then(r => { if (!r.ok) throw new Error('city.json ' + r.status); return r.json(); }), fetch('buildings.txt').then(r => { if (!r.ok) throw new Error('buildings.txt ' + r.status); return r.text(); }).then(t => { const s = atob(t.trim()), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; })]);
  } catch (e) { msg.textContent = 'No se bajaron los datos del mapa. Recargá la página para probar de nuevo. (' + e.message + ')'; return; }
  game.W = await buildWorld(city, bin, scene, progress, ASSETS);
  buildSidewalks(game.W);
  for (const [i, path] of game.W.trainPaths.entries()) game.trains.push(new Train(game, path, i ? 0.75 : 0.3, i ? -1 : 1));
  game.player = makePlayer();
  placePlayer(303, 441);
  // a parked Fiat 600 waiting at Primera Junta
  {
    const p = game.player, nr = game.W.nearestRoad(p.x, p.z, 40);
    if (nr) {
      const [ax, az, bx, bz] = nr.seg, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
      const px = ax + (bx - ax) * nr.t, pz = az + (bz - az) * nr.t, side = Math.sign((p.x - px) * -uz + (p.z - pz) * ux) || 1;
      const o = nr.road.w / 2 - 1.2, x = px - uz * o * side + ux * 4, z = pz + ux * o * side + uz * 4;
      const v = new Vehicle(game, 'fiat600', x, z, Math.atan2(ux, uz), { color: '#c0392b', mode: 'parked' }); v.uid = ++game.uid; game.vehicles.push(v);
    }
  }
  spawnTick(true);
  setupMissions();
  progress(1, 'Listo');
  // photographed city skies light and reflect the scene: an afternoon street by day, a lit square at night
  game.lights.envDay = game.lights.pmrem.fromEquirectangular(ASSETS.tex.wide_street_02).texture;
  game.lights.envNight = game.lights.pmrem.fromEquirectangular(ASSETS.tex.hansaplatz).texture;
  setupInput(); resize(); setNight(false);
  // warm up shaders
  updateCamera(0.016); rebuildHash(); renderer.compile(scene, camera); render();
  buildCharPicker(); game.cam.zoom = 0.7; game.cam.pitch = 0.08; game.cam.yaw = game.player.yaw + Math.PI;
  $('loading').classList.add('done'); $('start').classList.add('show');
  $('play').addEventListener('click', () => {
    game.camera.clearViewOffset();
    $('start').classList.remove('show'); $('hud').classList.add('on'); game.started = true; game.paused = false; game.audio.init();
    game.cam.zoom = 1; game.cam.pitch = 0.28; game.cam.yaw = game.player.yaw;
    if (game.audio.ctx && game.audio.ctx.state === 'suspended') game.audio.ctx.resume();
    const cv = renderer.domElement; try { const r = cv.requestPointerLock && cv.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (_) {}
    toast('#help', `Jugás como ${game.char.name}. Estás en Primera Junta y tenés un Fiat 600 rojo estacionado al lado: acercate y apretá <kbd>F</kbd>.`, 7000);
  });
  requestAnimationFrame(frame);
  window.__game = game; window.__step = update; window.__api = { enterExit, onMissionKey, Vehicle, Ped, Human, PEOPLE, setNight, setQuality, nearestPath };
}
boot();
