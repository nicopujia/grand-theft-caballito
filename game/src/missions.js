// ---------- jobs, races, collectibles, money and GPS ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('gtc_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('gtc_' + k, JSON.stringify(v)); } catch (e) {} },
};
const pesos = n => '$ ' + Math.round(n).toLocaleString('es-AR');
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function beep(freqs, dur = 0.12) {
  const A = game.audio; if (!A.ctx) return; const ctx = A.ctx, t0 = ctx.currentTime;
  freqs.forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0 + i * dur); g.gain.exponentialRampToValueAtTime(0.25, t0 + i * dur + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + (i + 1) * dur); o.connect(g); g.connect(A.master); o.start(t0 + i * dur); o.stop(t0 + (i + 1) * dur + 0.02); });
}

function makeBeacon(color, r = 2.2) {
  const g = new T.Group();
  const cyl = new T.Mesh(new T.CylinderGeometry(r, r, 40, 24, 1, true), new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, fog: false }));
  cyl.position.y = 20; const ring = new T.Mesh(new T.RingGeometry(r * 0.75, r, 32), new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, side: T.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.3; g.add(cyl, ring); g.renderOrder = 3; g.userData.noAO = cyl.userData.noAO = ring.userData.noAO = true; game.scene.add(g);
  return { g, set(x, z) { g.position.set(x, game.W.ground(x, z), z); }, remove() { game.scene.remove(g); } };
}

// directed route for cars (respects one-way streets), undirected on foot
function routeNodes(x0, z0, x1, z1, directed) {
  const W = game.W, s = W.nearestNode(x0, z0, directed), t = W.nearestNode(x1, z1); if (!s || !t) return [];
  const dist = new Map([[s, 0]]), prev = new Map(), heap = [[0, s]], done = new Set(); let it = 0;
  const push = (d, n) => { heap.push([d, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length && it++ < 12000) {
    const [d, n] = pop(); if (done.has(n)) continue; done.add(n); if (n === t) break;
    const nb = directed ? n.out.map(e => ({ n: e.b, len: e.len * (e.r.c <= 2 ? 0.85 : 1) })) : n.und;
    for (const { n: m, len } of nb) { const nd = d + len; if (nd < (dist.get(m) ?? 1e18)) { dist.set(m, nd); prev.set(m, n); push(nd, m); } }
  }
  if (!prev.has(t) && t !== s) return directed ? routeNodes(x0, z0, x1, z1, false) : [];
  const path = []; let c = t; while (c) { path.unshift(c); if (c === s) break; c = prev.get(c); }
  return path;
}

let MS = null; // created in setupMissions, once the world exists

function addMoney(n) { MS.money = Math.max(0, MS.money + n); store.set('money', MS.money); $('money').textContent = pesos(MS.money); if (n > 0) { const el = $('moneyplus'); el.textContent = '+' + pesos(n); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } }
function banner(big, small, good) { const b = $('banner'); b.innerHTML = `<b>${big}</b>${small ? `<span>${small}</span>` : ''}`; b.className = 'show ' + (good ? 'good' : 'bad'); clearTimeout(banner.t); banner.t = setTimeout(() => (b.className = ''), 3800); beep(good ? [523, 659, 784, 1046] : [392, 330, 262], 0.16); }
function objective(title, text) { const m = $('mission'); if (!title) { m.classList.remove('show'); return; } m.querySelector('b').textContent = title; m.querySelector('span').innerHTML = text; m.classList.add('show'); }
function setTimer(sec) { const t = $('mtimer'); if (sec == null) { t.textContent = ''; return; } const s = Math.max(0, Math.ceil(sec)); t.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; t.classList.toggle('low', s <= 10); }
function setGPS(x, z) { MS.gps = x == null ? null : { x, z, nodes: [], t: 0 }; }

// ---------- places people ask for ----------
function buildPlaces() {
  const W = game.W, c = W.city, out = [];
  for (const l of c.labels) out.push({ name: l.k === 'station' ? (l.t === 'Caballito' ? 'la estación Caballito' : `el subte ${l.t}`) : l.t, x: l.x, z: -l.y });
  out.push({ name: 'el Hospital Durand', x: 627, z: -751 }, { name: 'la cancha de Ferro', x: -289, z: 245 });
  const okK = /restaurant|cafe|bank|school|college|ice_cream|bar|pharmacy|supermarket|bakery|fast_food/;
  const sg = c.signs.filter(s => okK.test(s.k)); const r = rng(5150);
  for (let i = 0; i < 70 && sg.length; i++) { const s = sg[Math.floor(r() * sg.length)]; out.push({ name: s.t, x: s.x, z: -s.y }); }
  MS.places = out;
  // street corners, the way porteños give directions
  const corners = [];
  for (const nd of W.nodes) {
    if (nd.deg < 3) continue; const names = new Set();
    for (const rd of W.roads) if (rd.name && rd.nodes && rd.nodes.includes(nd)) names.add(rd.name.replace(/^Avenida /, 'Av. '));
    if (names.size >= 2) { const [a, b] = [...names]; corners.push({ name: `${a} y ${b}`, x: nd.x, z: nd.z }); }
  }
  MS.corners = corners;
}
function placeNear(fx, fz, minD, maxD, list) {
  const c = list.filter(p => { const d = Math.hypot(p.x - fx, p.z - fz); return d > minD && d < maxD && p.x > game.W.minX + 60 && p.x < game.W.maxX - 60 && p.z > game.W.minZ + 60 && p.z < game.W.maxZ - 60; });
  return c.length ? pick(c) : pick(list);
}

// ---------- job markers placed at real businesses ----------
function setupMarkers() {
  const s = game.W.city.signs, near = (re, x, z) => { let best = null, bd = 1e18; for (const g of s) if (re.test(g.t) || re.test(g.b || '')) { const d = Math.hypot(g.x - x, -g.y - z); if (d < bd) { bd = d; best = g; } } return best; };
  const piz = near(/pizz/i, 300, 440) || s[0];
  let gas = null, gd = 1e18; for (const g of s) if (g.k === 'amenity:fuel') { const d = Math.hypot(g.x, g.y); if (d < gd) { gd = d; gas = g; } }
  gas = gas || s[1];
  const mk = (kind, sg, color, label, title) => { const [x, z] = sidewalkSpot(sg.x, -sg.y); const b = makeBeacon(color, 1.6); b.set(x, z); MS.markers.push({ kind, x, z, b, color, label, title, place: sg.t }); };
  mk('delivery', piz, 0xff8a1f, 'D', 'Delivery'); mk('picada', gas, 0xe23b3b, 'P', 'Picada');
}

// ---------- figuritas: 30 stickers hidden around the barrio ----------
function setupFigus() {
  const W = game.W, c = W.city, spots = [];
  for (const [x, y, name] of c.props.statue || []) spots.push([x + 1.8, -y + 1.8, name || 'Una estatua']);
  for (const l of c.labels) spots.push([l.x, -l.y, l.t]);
  for (const [x, y, name] of c.props.subte || []) if (spots.length < 45) spots.push([x, -y, 'Subte ' + (name || '')]);
  const cv = canvas(128, 176), g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 176); g.fillStyle = '#8fcbef'; g.fillRect(6, 6, 116, 164); g.fillStyle = '#fff'; g.fillRect(6, 66, 116, 44);
  g.fillStyle = '#ffd666'; g.beginPath(); g.arc(64, 36, 22, 0, 7); g.fill(); g.fillStyle = '#1b2b5a'; g.font = '700 22px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.fillText('CABALLITO', 64, 96); g.font = '600 16px "Barlow Condensed", sans-serif'; g.fillText('FIGURITA', 64, 140);
  const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
  const mat = new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide }), geo = new T.PlaneGeometry(0.6, 0.82);
  MS.figuList = spots.slice(0, 30).map(([x, z, name], i) => {
    const m = new T.Mesh(geo, mat); m.position.set(x, W.ground(x, z) + 1.2, z); m.visible = !MS.figus.has(i); game.scene.add(m);
    return { i, x, z, name, m };
  });
}

// ---------- the three jobs ----------
const LINES = [n => `Llevame a ${n}, maestro.`, n => `A ${n}, por favor. Estoy re tarde.`, n => `¿Me llevás a ${n}? Y no me des vueltas, eh.`, n => `${n}, jefe. Volá que me espera mi vieja.`, n => `Hasta ${n}. Por Rivadavia no, que está imposible.`];
const FOOD = ['una grande de muzza', 'una fugazzeta rellena', 'dos de jamón y morrones', 'una docena de empanadas de carne', 'una napolitana y una fainá'];

function startTaxi() {
  const v = game.player.vehicle; if (!v || !v.t.taxi || MS.active) return;
  MS.active = { kind: 'taxi', fares: 0, earned: 0, state: 'seek', wait: 0 };
  banner('Tachero', 'Buscá pasajeros y llevalos rápido', true); nextPassenger();
}
function nextPassenger() {
  const a = MS.active, p = game.player, W = game.W;
  let spot = null;
  for (let k = 0; k < 200 && !spot; k++) { const e = W.edges[Math.floor(Math.random() * W.edges.length)]; if (e.r.c > 4) continue; const mx = (e.a.x + e.b.x) / 2, mz = (e.a.z + e.b.z) / 2, d = Math.hypot(mx - p.x, mz - p.z); if (d > 110 && d < 330) spot = sidewalkSpot(mx, mz); }
  if (!spot) spot = sidewalkSpot(p.x + 150, p.z);
  const np = nearestPath(spot[0], spot[1]); const ped = new Ped(game, np.path, np.s, 1); ped.x = spot[0]; ped.z = spot[1]; ped.state = 'wait'; ped.keep = true; game.peds.push(ped);
  a.ped = ped; a.state = 'seek'; a.time = null; a.beacon = makeBeacon(0x5ab0ff, 1.8); a.beacon.set(ped.x, ped.z);
  setGPS(ped.x, ped.z); objective('Tachero', `Buscá al pasajero que te hace señas. Viajes: ${a.fares}`); setTimer(null);
}
function taxiUpdate(dt) {
  const a = MS.active, p = game.player, v = p.vehicle;
  if (!v || !v.t.taxi) return fail('Te bajaste del taxi.');
  if (a.state === 'seek') {
    a.beacon.set(a.ped.x, a.ped.z);
    if (dist2(v, a.ped) < 9 && v.speed() < 2.5) {
      a.ped.dispose(); a.beacon.remove(); beep([660, 880]);
      a.dest = placeNear(v.x, v.z, 350, 1300, MS.places); const [dx, dz] = sidewalkSpot(a.dest.x, a.dest.z); a.dest.sx = dx; a.dest.sz = dz;
      const d = Math.hypot(dx - v.x, dz - v.z); a.time = d / 7 + 25; a.d = d; a.state = 'ride';
      a.beacon = makeBeacon(0xffd23f, 2.2); a.beacon.set(dx, dz); setGPS(dx, dz);
      toast('#help', '“' + pick(LINES)(a.dest.name) + '”', 5000);
      objective('Tachero', `Llevá al pasajero a <em>${a.dest.name}</em>.`);
    }
  } else if (a.state === 'ride') {
    a.time -= dt; setTimer(a.time);
    if (a.time <= 0) { a.beacon.remove(); a.state = 'pause'; a.wait = 2; toast('#help', 'El pasajero se bajó puteando y no te pagó.', 3500); beep([330, 262]); return; }
    if (Math.hypot(v.x - a.dest.sx, v.z - a.dest.sz) < 13 && v.speed() < 2.5) {
      const fare = Math.round((900 + a.d * 7 + a.time * 60) / 100) * 100; addMoney(fare); a.fares++; a.earned += fare; beep([784, 988, 1175]);
      a.beacon.remove(); a.state = 'pause'; a.wait = 2; setTimer(null); toast('#help', `Viaje cobrado: ${pesos(fare)}. Llevás ${a.fares} ${a.fares === 1 ? 'viaje' : 'viajes'}.`, 3500);
    }
  } else if (a.state === 'pause') { a.wait -= dt; if (a.wait <= 0) nextPassenger(); }
}

function startDelivery(mk) {
  if (MS.active) return;
  MS.active = { kind: 'delivery', n: 0, of: 5, shop: mk.place };
  banner('Delivery', `${mk.place} · 5 pedidos`, true); nextOrder();
}
function nextOrder() {
  const a = MS.active, p = game.player;
  a.dest = placeNear(p.x, p.z, 250, 950, MS.corners); a.food = pick(FOOD);
  const d = Math.hypot(a.dest.x - p.x, a.dest.z - p.z); a.time = d / 6 + 30;
  a.beacon = makeBeacon(0xffd23f, 2.6); a.beacon.set(a.dest.x, a.dest.z); setGPS(a.dest.x, a.dest.z);
  objective(`Delivery ${a.n + 1}/${a.of}`, `Llevá ${a.food} a <em>${a.dest.name}</em>.`);
}
function deliveryUpdate(dt) {
  const a = MS.active, p = game.player; a.time -= dt; setTimer(a.time);
  if (a.time <= 0) return fail('Se enfrió la pizza.');
  if (Math.hypot(p.x - a.dest.x, p.z - a.dest.z) < 12 && p.speed() < 3) {
    const tip = Math.round((1200 + a.time * 45) / 100) * 100; addMoney(tip); a.n++; a.beacon.remove(); beep([784, 988]);
    if (a.n >= a.of) return pass(`Repartiste los ${a.of} pedidos`, 6000);
    toast('#help', `Entregado. Propina: ${pesos(tip)}. Sale otro pedido.`, 3000); nextOrder();
  }
}

function startPicada(mk) {
  if (MS.active) return; const p = game.player, v = p.vehicle;
  if (!v) { toast('#help', 'Para la picada necesitás un auto. Conseguite uno y volvé.', 3500); return; }
  const W = game.W, start = W.nearestNode(v.x, v.z, true);
  let nodes = [start], len = 0;
  for (let attempt = 0; attempt < 40 && len < 2400; attempt++) {
    let nd = start; const ns = [nd], seen = new Set([nd]); let l = 0;
    while (l < 2600) {
      const opts = nd.out.filter(e => !seen.has(e.b) && e.r.c <= 4 && e.b.x > W.minX + 150 && e.b.x < W.maxX - 150 && e.b.z > W.minZ + 150 && e.b.z < W.maxZ - 150); if (!opts.length) break;
      opts.sort((a, b) => (a.r.c - b.r.c) + (Math.random() - 0.5) * 2.5);
      const e = opts[0]; ns.push(e.b); seen.add(e.b); l += e.len; nd = e.b;
    }
    if (l > len) { len = l; nodes = ns; }
  }
  if (len < 1200) { MS.why = 'short ' + Math.round(len); toast('#help', 'No encontré un buen circuito desde acá. Probá desde una avenida.', 3500); return; }
  const cps = []; let acc = 0;
  for (let i = 1; i < nodes.length; i++) { acc += Math.hypot(nodes[i].x - nodes[i - 1].x, nodes[i].z - nodes[i - 1].z); if (acc > 280 || i === nodes.length - 1) { cps.push(nodes[i]); acc = 0; } }
  // the rival lines up on the first stretch of the course, in its own lane
  const n0 = nodes[0], n1 = nodes[1], el = Math.hypot(n1.x - n0.x, n1.z - n0.z) || 1, ux = (n1.x - n0.x) / el, uz = (n1.z - n0.z) / el;
  const rival = new Vehicle(game, 'falcon', n0.x + ux * 6 - uz * 1.8, n0.z + uz * 6 + ux * 1.8, Math.atan2(ux, uz), { color: '#efece4', mode: 'rival', driver: true }); rival.uid = ++game.uid; rival.ai = { path: nodes.slice(1), stuck: 0, rev: 0, jam: 0 }; game.vehicles.push(rival);
  MS.active = { kind: 'picada', cps, i: 0, rival, count: 3.5, t: 0, nodes };
  MS.active.beacon = makeBeacon(0xe23b3b, 3); MS.active.beacon.set(cps[0].x, cps[0].z); setGPS(cps[0].x, cps[0].z);
  objective('Picada', `Ganale al Falcon blanco. ${cps.length} puntos de control.`);
}
function picadaUpdate(dt) {
  const a = MS.active, p = game.player, v = p.vehicle;
  if (a.count > 0) {
    const before = Math.ceil(a.count); a.count -= dt; const now = Math.ceil(a.count);
    if (v) { v.vx *= 0.5; v.vz *= 0.5; } a.rival.vx = a.rival.vz = 0;
    if (now !== before) banner(now > 0 ? String(now) : '¡YA!', '', true);
    return;
  }
  a.t += dt; setTimer(a.t);
  if (dist2(p, a.cps[a.i]) < 13) {
    a.i++; beep([880]);
    if (a.i >= a.cps.length) {
      const best = MS.best == null || a.t < MS.best; if (best) { MS.best = a.t; store.set('bestPicada', a.t); }
      return pass(`Tiempo: ${a.t.toFixed(1)} s${best ? ' · récord' : ''}`, 20000);
    }
    a.beacon.set(a.cps[a.i].x, a.cps[a.i].z); setGPS(a.cps[a.i].x, a.cps[a.i].z);
    objective('Picada', `Punto ${a.i + 1} de ${a.cps.length}. Ganale al Falcon blanco.`);
  }
  if (!a.rival.ai.path.length) return fail('Te ganó el Falcon.');
}
// the rival drives the race route with the same physics as everyone else
Vehicle.prototype.rivalStep = function (dt) {
  if (MS.active && MS.active.count > 0) { this.drive(dt, 0, 0, true); return; }
  this.health = 100;
  this.followPath(dt, this.ai.path, 24, null);
};

function pass(sub, bonus) {
  const a = MS.active; if (bonus) addMoney(bonus);
  banner('¡MISIÓN CUMPLIDA!', `${sub}${bonus ? ' · +' + pesos(bonus) : ''}`, true); endMission();
}
function fail(why) { if (!MS.active) return; banner('MISIÓN FALLADA', why, false); endMission(); }
function endMission() {
  const a = MS.active; if (!a) return;
  if (a.beacon) a.beacon.remove(); if (a.ped && !a.ped.dead) a.ped.keep = false;
  if (a.rival) { a.rival.mode = 'free'; a.rival.ai = null; }
  if (a.kind === 'taxi' && a.fares) toast('#help', `Terminaste el turno con ${a.fares} ${a.fares === 1 ? 'viaje' : 'viajes'} y ${pesos(a.earned)}.`, 4000);
  MS.active = null; objective(null); setTimer(null); setGPS(null);
}

// ---------- per-frame ----------
function missionsUpdate(dt) {
  const p = game.player;
  for (const mk of MS.markers) mk.b.g.visible = !MS.active;
  // prompts at job markers
  let prompt = null;
  if (!MS.active) for (const mk of MS.markers) if (Math.hypot(p.x - mk.x, p.z - mk.z) < 4.5) prompt = mk;
  MS.prompt = prompt;
  if (prompt && !game.over) { const h = $('help'); h.innerHTML = prompt.kind === 'delivery' ? `Apretá <kbd>E</kbd> para laburar de delivery en ${prompt.place}.` : `Apretá <kbd>E</kbd> para correr una picada.`; h.classList.add('show'); game.helpLock = true; }
  else if (game.helpLock && !MS.taxiHint) { $('help').classList.remove('show'); game.helpLock = false; }
  const v = p.vehicle, taxiHint = !MS.active && v && v.t.taxi;
  if (taxiHint && !MS.taxiHint) { toast('#help', 'Apretá <kbd>T</kbd> para laburar de tachero.', 4000); }
  MS.taxiHint = taxiHint;
  if (MS.active) {
    if (game.over) fail(game.over.word === 'wasted' ? 'Palmaste.' : 'Te agarró la cana.');
    else if (MS.active.kind === 'taxi') taxiUpdate(dt);
    else if (MS.active.kind === 'delivery') deliveryUpdate(dt);
    else if (MS.active.kind === 'picada') picadaUpdate(dt);
  }
  // figuritas
  for (const f of MS.figuList) {
    if (!f.m.visible) continue;
    f.m.rotation.y += dt * 2; f.m.position.y = game.W.ground(f.x, f.z) + 1.2 + Math.sin(game.time * 2 + f.i) * 0.15;
    if (Math.hypot(p.x - f.x, p.z - f.z) < (p.vehicle ? 3.2 : 2.2)) {
      f.m.visible = false; MS.figus.add(f.i); store.set('figus', [...MS.figus]); addMoney(500); beep([988, 1319]);
      const n = MS.figus.size; toast('#help', `Figurita ${n}/30: ${f.name}.${n === 30 ? ' ¡Llenaste el álbum!' : ''}`, 3500);
      if (n === 30) { addMoney(50000); banner('¡ÁLBUM COMPLETO!', '+' + pesos(50000), true); }
    }
  }
  // GPS
  const g = MS.gps;
  if (g) { g.t -= dt; if (g.t <= 0) { g.t = 1.2; g.nodes = routeNodes(p.x, p.z, g.x, g.z, !!p.vehicle); } }
  // minimap blips
  MS.blips = [];
  if (!MS.active) for (const mk of MS.markers) MS.blips.push({ x: mk.x, z: mk.z, color: '#' + mk.b.g.children[1].material.color.getHexString(), label: mk.label });
  if (g) MS.blips.push({ x: g.x, z: g.z, color: '#ffd23f', label: '' });
}
function onMissionKey(code) {
  if (code === 'KeyE' && MS.prompt) { const mk = MS.prompt; if (mk.kind === 'delivery') startDelivery(mk); else startPicada(mk); return true; }
  if (code === 'KeyT' && !MS.active) { startTaxi(); return true; }
  if (code === 'KeyX' && MS.active) { fail('La abandonaste.'); return true; }
  return false;
}
function setupMissions() {
  MS = game.ms = { money: store.get('money', 0), active: null, markers: [], blips: [], gps: null, figus: new Set(store.get('figus', [])), best: store.get('bestPicada', null) };
  buildPlaces(); setupMarkers(); setupFigus(); $('money').textContent = pesos(MS.money); }
