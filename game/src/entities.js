// ---------- entities: vehicles, people, train ----------
const VTYPES = {
  fiat600: { name: 'Fiat 600', L: 3.3, W: 1.42, H: 1.38, colors: ['#e9e1c9', '#8fb7c9', '#c0392b', '#f2c14e', '#6d8a5a'], maxV: 30, acc: 6, kind: 'small', w: 2 },
  r12: { name: 'Renault 12', L: 4.35, W: 1.64, H: 1.43, colors: ['#f1efe8', '#d8c9a6', '#7fa6c4', '#9e2b25', '#5a6b4d'], maxV: 42, acc: 7.5, kind: 'sedan', w: 3 },
  falcon: { name: 'Ford Falcon', L: 4.7, W: 1.8, H: 1.42, colors: ['#efece4', '#cfc6a8', '#3c5a7a', '#8a8f94'], maxV: 46, acc: 8, kind: 'sedan', w: 2 },
  p504: { name: 'Peugeot 504', L: 4.5, W: 1.69, H: 1.45, colors: ['#e8e6df', '#a7a9ab', '#c9b48a', '#2f4f6f'], maxV: 44, acc: 7.8, kind: 'sedan', w: 2 },
  gol: { name: 'Volkswagen Gol', L: 3.9, W: 1.66, H: 1.46, colors: ['#c0392b', '#b8bcc0', '#1e1f22', '#f2f2f0', '#2d5f8f'], maxV: 48, acc: 9, kind: 'hatch', w: 4 },
  hilux: { name: 'Toyota Hilux', L: 5.3, W: 1.85, H: 1.8, colors: ['#b8bcc0', '#f2f2f0', '#2a2b2e', '#7a1f1f'], maxV: 44, acc: 8.5, kind: 'pickup', w: 1 },
  taxi: { name: 'Taxi', L: 4.4, W: 1.72, H: 1.47, colors: ['#141414'], maxV: 46, acc: 8.5, kind: 'sedan', taxi: true, w: 4 },
  bus: { name: 'Colectivo', L: 11.8, W: 2.5, H: 3.0, colors: ['#1f5aa8', '#c8202f', '#f2b705', '#1b8a4b', '#e86a1a', '#6a2c8a'], maxV: 24, acc: 3.2, kind: 'bus', w: 0 },
  police: { name: 'Patrullero', L: 4.6, W: 1.78, H: 1.5, colors: ['#f4f6f8'], maxV: 54, acc: 11, kind: 'sedan', police: true, w: 0 },
};
// bus lines that really run through Caballito
const BUS_LINES = [1, 2, 5, 8, 15, 25, 26, 36, 42, 44, 49, 55, 63, 65, 76, 84, 85, 86, 88, 92, 96, 99, 103, 104, 105, 112, 124, 132, 134, 135, 141, 146, 172, 180];
const CAR_POOL = Object.entries(VTYPES).flatMap(([k, v]) => Array(v.w).fill(k));

const TRAIN_MAT = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.45 });
const LINE_GEO = new T.PlaneGeometry(1.5, 0.3), lineMats = new Map();
function lineBoard(n) {
  if (lineMats.has(n)) return lineMats.get(n);
  const c = canvas(256, 52), g = c.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, 256, 52);
  g.fillStyle = '#ffb347'; g.font = '700 40px "Barlow Condensed", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), 256 / 2, 28);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  const m = new T.MeshBasicMaterial({ map: t, toneMapped: false }); lineMats.set(n, m); return m;
}
class Vehicle {
  constructor(game, type, x, z, yaw, opts = {}) {
    const t = this.t = VTYPES[type]; this.type = type; this.game = game;
    this.color = opts.color || pick(t.colors);
    this.accent = t.kind === 'bus' ? pick(['#f2f2f0', '#f2b705', '#1b1b1b', '#9bd1f2']) : null;
    this.line = t.kind === 'bus' ? pick(BUS_LINES) : 0;
    const P = carParts(type);
    this.obj = new T.Group();
    const add = (geo, mat, shadow) => { if (!geo) return null; const m = new T.Mesh(geo, mat); m.castShadow = !!shadow; m.receiveShadow = true; this.obj.add(m); return m; };
    add(P.paint, paintMat(this.color), true); add(P.dark, CAR_DARK, true); add(P.light, CAR_LIGHTS); add(P.plates, PLATE_MAT);
    add(P.accent, paintMat(t.taxi ? '#f2c400' : t.police ? '#1d3f94' : (this.accent || '#f2f2f0')), true);
    if (P.red) { this.red = add(P.red, CAR_LIGHTS); this.blue = add(P.blue, CAR_LIGHTS); }
    if (this.line) { const m = lineBoard(this.line); const f = new T.Mesh(LINE_GEO, m); f.position.set(0, 2.78, t.L / 2 + 0.035); const bk = new T.Mesh(LINE_GEO, m); bk.position.set(0, 2.6, -t.L / 2 - 0.035); bk.rotation.y = Math.PI; this.obj.add(f, bk); }
    game.scene.add(this.obj);
    this.x = x; this.z = z; this.yaw = yaw; this.y = game.W.ground(x, z);
    this.vx = 0; this.vz = 0; this.yawRate = 0; this.health = 100;
    this.mode = opts.mode || 'parked'; this.driver = opts.driver ?? false; this.ai = null; this.sleep = 0;
    this.L = t.L; this.Wd = t.W; this.mass = t.kind === 'bus' ? 6 : t.kind === 'small' ? 0.8 : 1;
    const n = Math.max(2, Math.ceil(t.L / (t.W * 0.9)));
    this.circ = []; for (let i = 0; i < n; i++) this.circ.push(-t.L / 2 + t.W / 2 + i * (t.L - t.W) / (n - 1));
    this.sync();
  }
  get name() { return this.t.kind === 'bus' ? `Colectivo línea ${this.line}` : this.t.name; }
  get nameEl() { return this.t.kind === 'bus' ? `el colectivo de la línea ${this.line}` : this.t.taxi ? 'el taxi' : this.t.police ? 'el patrullero' : 'el ' + this.t.name; }
  speed() { return Math.hypot(this.vx, this.vz); }
  fwdSpeed() { return this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw); }
  dispose() { this.game.scene.remove(this.obj); this.dead = true; }
  sync() {
    this.obj.position.set(this.x, this.y, this.z); this.obj.rotation.y = this.yaw;
    if (this.red) { const on = this.siren && (this.game.time * 6 | 0) % 2; this.red.visible = !!(this.siren && on); this.blue.visible = !!(this.siren && !on); }
  }
  drive(dt, thr, steer, hb) {
    const t = this.t, s = Math.sin(this.yaw), c = Math.cos(this.yaw), dead = this.health <= 0;
    let vf = this.vx * s + this.vz * c, vl = -this.vx * c + this.vz * s;
    if (dead) thr = 0;
    if (thr > 0) { if (vf < -0.5) vf += 16 * dt * thr; else vf += t.acc * 1.5 * thr * dt * Math.max(0, 1 - Math.pow(Math.max(0, vf) / t.maxV, 1.6)); }
    else if (thr < 0) { if (vf > 0.5) vf -= 16 * dt * -thr; else vf -= t.acc * 0.55 * -thr * dt * Math.max(0, 1 + vf / (t.maxV * 0.3)); }
    vf *= Math.exp(-(0.05 + (thr === 0 ? 0.3 : 0) + (this.mode === 'free' ? 1.2 : 0)) * dt);
    if (hb) vf *= Math.exp(-1.4 * dt);
    vl *= Math.exp(-(hb ? 1.5 : t.kind === 'bus' ? 10 : 7) * dt);
    const steerAng = steer * (t.kind === 'bus' ? 0.5 : 0.6) * (1 - Math.min(Math.abs(vf) / 75, 0.55));
    let yr = -vf / (t.L * 0.62) * Math.tan(steerAng); if (hb) yr *= 1.4;
    this.yawRate = lerp(this.yawRate, yr, 1 - Math.exp(-10 * dt));
    this.vx = s * vf - c * vl; this.vz = c * vf + s * vl;
    this.yaw += this.yawRate * dt;
    this.x += this.vx * dt; this.z += this.vz * dt;
    this.collideWorld();
    this.y = lerp(this.y, this.game.W.ground(this.x, this.z), 1 - Math.exp(-12 * dt));
  }
  collideWorld() {
    const grid = this.game.W.grid, out = this.game._out, r = this.t.W / 2;
    let hit = false, nx = 0, nz = 0, torque = 0;
    for (const o of this.circ) {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw), cx = this.x + s * o, cz = this.z + c * o;
      grid.resolve(cx, cz, r, out);
      if (out.hit) { this.x += out.x - cx; this.z += out.z - cz; nx += out.nx; nz += out.nz; hit = true; torque += o * ((s * out.nz - c * out.nx)); }
    }
    if (hit) {
      const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const vn = this.vx * nx + this.vz * nz;
      if (vn < 0) {
        this.vx -= 1.3 * vn * nx; this.vz -= 1.3 * vn * nz;
        this.yawRate += clamp(torque * vn * 0.08, -2, 2);
        if (-vn > 4) this.damage(-vn * 1.6, -vn);
      }
    }
  }
  damage(d, impact) {
    this.health = Math.max(0, this.health - d);
    if (this.game.player.vehicle === this) this.game.audio.crash(impact);
  }
  // ---------------- traffic AI ----------------
  startAI(e, s, lane) { this.mode = 'ai'; this.driver = true; this.ai = { e, s, lane, off: e.r.laneOff(lane), v: e.r.speed * 0.7, drv: 0.8 + Math.random() * 0.3, wait: 0, ignore: 0 }; }
  aiStep(dt, game) {
    const a = this.ai, W = game.W; let e = a.e;
    const rem = e.len - a.s;
    let target = e.r.speed * a.drv;
    if (this.t.kind === 'bus') target = Math.min(target, 11);
    if (e.b.deg >= 3 && rem < 18) target = Math.min(target, 6 + rem * 0.45);
    let red = false;
    if (e.b.sig) {
      const st = W.sigState(e.b, W.sigGroup(e.b, e), game.time), back = Math.max(6, e.r.w / 2 + 2.5), stop = rem - back;
      if ((st === 2 && stop > -1.5) || (st === 1 && stop > 5)) { target = Math.min(target, Math.sqrt(2 * 4.5 * Math.max(0, stop - 1))); red = true; }
    }
    if (a.ignore > 0) a.ignore -= dt;
    else {
      const gap = game.gapAhead(this, e.dx, e.dz, 22);
      if (gap < 22) { const tv = Math.sqrt(2 * 5 * Math.max(0, gap - 2.2)); if (tv < target) { target = tv; if (!red && a.v < 0.2) { a.wait += dt; if (a.wait > 7) { a.ignore = 2; a.wait = 0; } } } }
      else a.wait = 0;
    }
    a.v += clamp(target - a.v, -9 * dt, 3.2 * dt);
    a.s += a.v * dt;
    while (a.s > e.len) {
      a.s -= e.len;
      let cand = e.b.out.filter(x => x !== e.rev && x.r.c <= (this.t.kind === 'bus' ? 3 : 5));
      if (!cand.length) cand = e.b.out;
      if (!cand.length) { this.despawn = true; return; }
      const same = cand.filter(x => x.r === e.r);
      const nx = same.length && Math.random() < 0.6 ? same[0] : pick(cand);
      if (nx.r !== e.r) a.lane = Math.floor(Math.random() * nx.r.lanes);
      a.lane = Math.min(a.lane, nx.r.lanes - 1);
      e = a.e = nx;
    }
    a.off = lerp(a.off, e.r.laneOff(a.lane), 1 - Math.exp(-2 * dt));
    const tx = e.a.x + e.dx * a.s - e.dz * a.off, tz = e.a.z + e.dz * a.s + e.dx * a.off;
    const k = 1 - Math.exp(-7 * dt), ox = this.x, oz = this.z;
    this.x = lerp(this.x, tx, k); this.z = lerp(this.z, tz, k);
    const ty = Math.atan2(e.dx, e.dz);
    this.yaw += angDiff(this.yaw, ty) * (1 - Math.exp(-5 * dt));
    this.vx = (this.x - ox) / dt; this.vz = (this.z - oz) / dt;
    this.y = lerp(this.y, W.ground(this.x, this.z), 0.2);
    this.braking = target < a.v - 0.5;
  }
  // ---------------- path driving shared by police and the race rival ----------------
  // brakes for the sharpest turn coming up, steers at a point a little ahead, and recovers if it jams
  followPath(dt, path, vmax, direct) {
    const a = this.ai;
    while (path.length > 1) {
      const n0 = path[0], n1 = path[1], d0 = Math.hypot(n0.x - this.x, n0.z - this.z);
      const passed = d0 < 30 && (this.x - n0.x) * (n1.x - n0.x) + (this.z - n0.z) * (n1.z - n0.z) > 0;
      if (d0 < 9 || passed) path.shift(); else break;
    }
    let tx, tz, target = vmax;
    if (direct) { tx = direct.x; tz = direct.z; }
    else if (path.length) {
      const n0 = path[0], n1 = path[1] || n0; tx = n0.x * 0.65 + n1.x * 0.35; tz = n0.z * 0.65 + n1.z * 0.35;
      let px = this.x, pz = this.z, hx = Math.sin(this.yaw), hz = Math.cos(this.yaw), d = 0;
      for (let i = 0; i < Math.min(path.length, 6); i++) {
        const nx = path[i].x - px, nz = path[i].z - pz, L = Math.hypot(nx, nz) || 1; d += L;
        const turn = Math.acos(clamp((hx * nx + hz * nz) / L, -1, 1));
        if (turn > 0.45) { const vt = 7 + (1 - turn / Math.PI) * 7; target = Math.min(target, Math.sqrt(vt * vt + 2 * 6 * Math.max(0, d - L - 4))); }
        hx = nx / L; hz = nz / L; px = path[i].x; pz = path[i].z;
      }
    } else { this.drive(dt, 0, 0, true); return; }
    const gap = game.gapAhead(this, Math.sin(this.yaw), Math.cos(this.yaw), 35);
    if (gap < 35) target = Math.min(target, Math.sqrt(2 * 7 * Math.max(0, gap - 3)));
    const diff = angDiff(this.yaw, Math.atan2(tx - this.x, tz - this.z)), sp = this.fwdSpeed();
    let steer = clamp(-diff * 2.6, -1, 1), thr = sp < target - 1 ? 1 : sp > target + 1.5 ? -0.6 : 0.25;
    if (Math.abs(diff) > 1.4 && sp > 6) thr = -0.6;
    if (a.rev > 0) { a.rev -= dt; thr = -1; steer = -steer; }
    else if (this.speed() < 1.2 && thr > 0) { a.stuck += dt; a.jam = (a.jam || 0) + dt; if (a.stuck > 1.3) { a.rev = 1; a.stuck = 0; } }
    else { a.stuck = 0; a.jam = Math.max(0, (a.jam || 0) - dt * 0.5); }
    if (a.jam > 5 && path.length > 1) {
      // still jammed: put it back on the road at the next corner, facing the way it has to go
      const n0 = path[0], n1 = path[1]; this.x = n0.x; this.z = n0.z; this.yaw = Math.atan2(n1.x - n0.x, n1.z - n0.z); this.vx = this.vz = 0; this.yawRate = 0; a.jam = 0; path.shift();
    }
    this.drive(dt, thr, steer, false);
  }
  // ---------------- police pursuit ----------------
  policeStep(dt, game) {
    const p = game.player, px = p.x, pz = p.z, d = Math.hypot(px - this.x, pz - this.z);
    const a = this.ai || (this.ai = { path: [], t: 0, stuck: 0, rev: 0 });
    a.t -= dt;
    const clear = d < 55 && game.W.grid.ray(this.x, this.z, px, pz) >= 1;
    if (!clear && (a.t <= 0 || !a.path.length)) { a.path = game.route(this.x, this.z, px, pz); a.t = 1.2; }
    this.followPath(dt, a.path, clear && d < 14 ? (p.speed() < 2 ? 4 : 30) : 30, clear ? { x: px, z: pz } : null);
  }
}

// ---------- people ----------
const SKIN = ['#f1c9a5', '#e0ac69', '#c68642', '#8d5524', '#f6d7c3', '#d9a066'];
const HAIR = ['#1b1b1b', '#3b2a1e', '#5a3b22', '#8c6239', '#c9a15b', '#7a7a7a', '#d4d4d4'];
const SHIRT = ['#2d5f8f', '#c0392b', '#f2f2f0', '#1e1f22', '#3f7f5f', '#e3a72f', '#7d3c98', '#9fc5e8', '#555b62', '#d35400', '#e8b4b8'];
const PANTS = ['#2b3a55', '#1e1f22', '#4a4a4a', '#6b5b45', '#2f4f6f', '#8a7a62'];
function animPerson(m, speed, dt) {
  m.locomote(speed);
  const c = game.camera ? game.camera.position : null;
  m.update(dt, c ? Math.hypot(m.root.position.x - c.x, m.root.position.z - c.z) : 0);
}

class Ped {
  constructor(game, path, s, dir) {
    this.game = game; this.m = new Human(pick(PEOPLE.PED_POOL)); game.scene.add(this.m.root);
    this.path = path; this.s = s; this.dir = dir; this.speed = 1.1 + Math.random() * 0.6;
    this.state = 'walk'; this.t = 0; this.L = 0.5; this.Wd = 0.5;
    const p = this.at(); this.x = p[0]; this.z = p[1]; this.y = game.W.ground(this.x, this.z); this.yaw = 0; this.vx = this.vz = this.vy = 0;
  }
  at() {
    const P = this.path, cum = P.cum; let i = 1; while (i < cum.length - 1 && cum[i] < this.s) i++;
    const t = (this.s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
    return [lerp(P.pts[i - 1][0], P.pts[i][0], t), lerp(P.pts[i - 1][1], P.pts[i][1], t)];
  }
  dispose() { this.m.dispose(this.game.scene); this.dead = true; }
  knock(vx, vz, hard) {
    if (this.state === 'down') return;
    this.state = 'down'; this.t = 0; this.vx = vx; this.vz = vz; this.vy = Math.min(7, 2 + Math.hypot(vx, vz) * 0.3);
    this.game.audio.thud();
  }
  scare(fx, fz) { if (this.state === 'walk' && !this.keep) { this.state = 'flee'; this.t = 0; const a = this.path.dirAt(this.s); this.dir = (a[0] * (this.x - fx) + a[1] * (this.z - fz)) >= 0 ? 1 : -1; } }
  update(dt) {
    const g = this.game;
    if (this.state === 'down') {
      this.t += dt; this.vy -= 18 * dt; this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt;
      const gy = g.W.ground(this.x, this.z); if (this.y < gy) { this.y = gy; this.vy = 0; this.vx *= Math.exp(-6 * dt); this.vz *= Math.exp(-6 * dt); }
      const o = g.W.grid.resolve(this.x, this.z, 0.3, g._out); this.x = o.x; this.z = o.z;
      this.m.play(this.t < 4.2 ? 'Death_D' : 'LayToIdle', 0.15, true); this.m.update(dt, 0);
      if (this.t > 5.6) { this.state = 'flee'; this.t = 0; this.snapToPath(); }
    } else if (this.state === 'wait') {
      // hailing a taxi: arm up, waving
      this.m.play('Idle_Rail_Call', 0.3); this.m.update(dt, 0);
      const p = g.player; this.yaw += angDiff(this.yaw, Math.atan2(p.x - this.x, p.z - this.z)) * (1 - Math.exp(-3 * dt));
      this.y = g.W.ground(this.x, this.z);
    } else {
      const sp = this.state === 'flee' ? 4.6 : this.speed;
      if (this.state === 'flee') { this.t += dt; if (this.t > 6) this.state = 'walk'; }
      this.s += this.dir * sp * dt;
      const P = this.path;
      if (this.s < 0 || this.s > P.len) {
        const end = this.s < 0 ? 0 : 1, here = end ? P.pts[P.pts.length - 1] : P.pts[0];
        const opts = g.sidewalkLinks(here[0], here[1], P);
        if (opts.length) { const o = pick(opts); this.path = o.path; this.s = o.end ? o.path.len - 0.01 : 0.01; this.dir = o.end ? -1 : 1; }
        else { this.dir *= -1; this.s = clamp(this.s, 0, P.len); }
      }
      const [tx, tz] = this.at(), k = 1 - Math.exp(-10 * dt);
      const ox = this.x, oz = this.z; this.x = lerp(this.x, tx, k); this.z = lerp(this.z, tz, k);
      const mv = Math.hypot(this.x - ox, this.z - oz);
      if (mv > 1e-4) this.yaw += angDiff(this.yaw, Math.atan2(this.x - ox, this.z - oz)) * (1 - Math.exp(-10 * dt));
      this.y = lerp(this.y, g.W.ground(this.x, this.z), 0.3);
      animPerson(this.m, mv / dt, dt);
    }
    this.m.root.position.set(this.x, this.y, this.z); this.m.root.rotation.y = this.yaw;
  }
  snapToPath() {
    const P = this.path; let best = 0, bd = 1e18, acc = 0;
    for (let i = 0; i < P.pts.length - 1; i++) {
      const [ax, az] = P.pts[i], [bx, bz] = P.pts[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
      const t = L2 ? clamp(((this.x - ax) * dx + (this.z - az) * dz) / L2, 0, 1) : 0, d = (ax + dx * t - this.x) ** 2 + (az + dz * t - this.z) ** 2;
      if (d < bd) { bd = d; best = acc + t * Math.sqrt(L2); } acc += Math.sqrt(L2);
    }
    this.s = best;
  }
}

// ---------- the Sarmiento line train ----------
class Train {
  constructor(game, pts, startFrac, dir) {
    this.game = game; this.pts = pts; this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.len = this.cum[this.cum.length - 1]; this.s = this.len * startFrac; this.dir = dir; this.v = 0; this.wait = 0; this.n = 7; this.cl = 20; this.gap = 1.2;
    this.cars = [];
    const G = new Geo(), body = lin('#e6e9ec'), band = lin('#2b78c5'), glass = lin('#1f2b33'), roof = lin('#9aa0a6'), dark = lin('#2a2c2e');
    G.box(0, 2.15, 0, 3.0, 3.3, this.cl, body); G.box(0, 2.45, 0, 3.02, 1.0, this.cl * 0.97, glass); G.box(0, 1.55, 0, 3.03, 0.28, this.cl * 0.98, band);
    G.box(0, 3.85, 0, 2.8, 0.25, this.cl * 0.98, roof); G.box(0, 0.45, 0, 2.6, 0.6, this.cl * 0.9, dark);
    for (const z of [-this.cl / 2 + 3, this.cl / 2 - 3]) { G.box(1.52, 1.8, z, 0.04, 2.4, 1.3, lin('#c9ccd0')); G.box(-1.52, 1.8, z, 0.04, 2.4, 1.3, lin('#c9ccd0')); }
    const geo = G.build();
    const HG = new Geo(); HG.box(0, 2.6, this.cl / 2 + 0.02, 2.6, 1.1, 0.06, glass); HG.box(0, 1.2, this.cl / 2 + 0.03, 2.9, 0.5, 0.05, lin('#f2c400'));
    const hgeo = HG.build();
    const LG = new Geo(); LG.box(0.9, 1.0, this.cl / 2 + 0.05, 0.3, 0.2, 0.04, lin('#fff6d8')); LG.box(-0.9, 1.0, this.cl / 2 + 0.05, 0.3, 0.2, 0.04, lin('#fff6d8')); const lgeo = LG.build();
    for (let i = 0; i < this.n; i++) {
      const o = new T.Group(), m = new T.Mesh(geo, TRAIN_MAT); m.castShadow = true; o.add(m);
      if (i === 0 || i === this.n - 1) { const h = new T.Mesh(hgeo, TRAIN_MAT); const l = new T.Mesh(lgeo, CAR_LIGHTS); if (i === this.n - 1) { h.rotation.y = Math.PI; l.rotation.y = Math.PI; } o.add(h, l); }
      game.scene.add(o); this.cars.push({ o, x: 0, z: 0, yaw: 0, L: this.cl, Wd: 3.1, kind: 'train' });
    }
    if (game.W.stationPos) { const [sx, sz] = game.W.stationPos; let bd = 1e18; for (let i = 0; i < pts.length - 1; i++) { const d = Math.hypot(pts[i][0] - sx, pts[i][1] - sz); if (d < bd) { bd = d; this.st = this.cum[i]; } } if (bd > 120) this.st = null; }
    this.place();
  }
  posAt(s) {
    s = clamp(s, 0, this.len); let i = 1; while (i < this.cum.length - 1 && this.cum[i] < s) i++;
    const t = (s - this.cum[i - 1]) / Math.max(1e-6, this.cum[i] - this.cum[i - 1]), a = this.pts[i - 1], b = this.pts[i];
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  }
  place() {
    const span = this.n * (this.cl + this.gap);
    this.cars.forEach((c, i) => {
      const mid = this.s - this.dir * ((this.cl + this.gap) * i + this.cl / 2);
      const p0 = this.posAt(mid - this.dir * this.cl * 0.4), p1 = this.posAt(mid + this.dir * this.cl * 0.4);
      c.x = (p0[0] + p1[0]) / 2; c.z = (p0[1] + p1[1]) / 2; c.yaw = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
      c.o.position.set(c.x, 0.2, c.z); c.o.rotation.y = c.yaw;
    });
    this.span = span;
  }
  update(dt) {
    const span = this.n * (this.cl + this.gap), lo = span + 5, hi = this.len - 5;
    if (this.wait > 0) { this.wait -= dt; this.v = 0; }
    else {
      const ahead = this.dir > 0 ? hi - this.s : this.s - lo;
      let target = 16;
      if (this.st != null) { const ds = (this.st + this.dir * span / 2 - this.s) * this.dir; if (ds > 0) target = Math.min(target, Math.sqrt(2 * 0.8 * ds) + 0.2); if (ds > 0 && ds < 0.6 && this.v < 1.5) { this.wait = 18; this.stopped = true; this.s += ds * this.dir; } }
      target = Math.min(target, Math.sqrt(2 * 0.8 * Math.max(0, ahead)));
      this.v += clamp(target - this.v, -1.2 * dt, 0.7 * dt);
      this.s += this.dir * this.v * dt;
      if (ahead < 0.5) { this.dir *= -1; this.s = this.dir > 0 ? this.s - span : this.s + span; this.wait = 12; }
    }
    this.s = clamp(this.s, 0, this.len);
    this.place();
  }
}
