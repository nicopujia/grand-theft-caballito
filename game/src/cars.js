// ---------- cars: extruded side profiles with rounded edges and PBR paint ----------
// shared look-up texture for the dark parts: column 0 glass, 1 rubber and plastic, 2 chrome
const DARK_LUT = (() => {
  const d = new Uint8Array([0, 14, 0, 255, 0, 225, 0, 255, 0, 85, 255, 255]);
  const t = new T.DataTexture(d, 3, 1); t.needsUpdate = true; t.magFilter = t.minFilter = T.NearestFilter; return t;
})();
const UV_GLASS = 1 / 6, UV_RUBBER = 3 / 6, UV_CHROME = 5 / 6;
const CAR_DARK = new T.MeshPhysicalMaterial({ vertexColors: true, roughnessMap: DARK_LUT, metalnessMap: DARK_LUT, roughness: 1, metalness: 1, side: T.DoubleSide, envMapIntensity: 1.2 });
const CAR_LIGHTS = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
const PAINTS = new Map();
function paintMat(hex) {
  if (!PAINTS.has(hex)) PAINTS.set(hex, new T.MeshPhysicalMaterial({ color: hex, metalness: 0.15, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6 }));
  return PAINTS.get(hex);
}
// Mercosur plates: white with the blue ARGENTINA band
const PLATE_TEX = (() => {
  const c = canvas(512, 256), g = c.getContext('2d'), r = rng(7); const L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  for (let i = 0; i < 8; i++) {
    const x = (i % 4) * 128, y = Math.floor(i / 4) * 128;
    g.fillStyle = '#f4f4f2'; g.fillRect(x + 2, y + 34, 124, 60); g.fillStyle = '#1d3f94'; g.fillRect(x + 2, y + 34, 124, 14);
    g.fillStyle = '#fff'; g.font = '700 10px sans-serif'; g.textAlign = 'center'; g.fillText('REPÚBLICA ARGENTINA', x + 64, y + 45);
    g.fillStyle = '#111'; g.font = '700 26px "Barlow Condensed", monospace';
    const t = L[Math.floor(r() * 23)] + L[Math.floor(r() * 23)] + ' ' + String(Math.floor(r() * 900) + 100) + ' ' + L[Math.floor(r() * 23)] + L[Math.floor(r() * 23)];
    g.fillText(t, x + 64, y + 82);
  }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
})();
const PLATE_MAT = new T.MeshStandardMaterial({ map: PLATE_TEX, roughness: 0.5 });

const PROFILES = {
  // body side profile [z along length as a fraction of half-length, y in metres]; cabin; belt height
  sedan: { body: [[-1, 0.34], [-1, 0.74], [-0.93, 0.87], [-0.55, 0.92], [0.45, 0.92], [0.84, 0.86], [0.98, 0.72], [1, 0.5], [1, 0.34]], cab: [[-0.46, 0.91], [-0.24, 1], [0.16, 1], [0.42, 0.91]] },
  hatch: { body: [[-1, 0.34], [-1, 0.86], [-0.95, 0.92], [0.42, 0.92], [0.84, 0.85], [0.98, 0.7], [1, 0.5], [1, 0.34]], cab: [[-0.93, 0.91], [-0.86, 1], [0.12, 1], [0.4, 0.91]] },
  small: { body: [[-1, 0.34], [-1, 0.7], [-0.86, 0.84], [0.62, 0.86], [0.92, 0.75], [1, 0.58], [1, 0.34]], cab: [[-0.68, 0.85], [-0.5, 1], [0.2, 1], [0.45, 0.85]] },
  pickup: { body: [[-1, 0.42], [-1, 0.98], [0.5, 0.98], [0.88, 0.94], [1, 0.8], [1, 0.42]], cab: [[-0.22, 0.97], [-0.17, 1], [0.24, 1], [0.48, 0.97]] },
  bus: { body: [[-1, 0.38], [-1, 0.96], [-0.985, 1], [0.97, 1], [1, 0.92], [1, 0.38]], cab: null },
};
function colored(g, hex, u) {
  const n = g.attributes.position.count, c = new T.Color(hex), col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; uv[i * 2] = u ?? 0.5; uv[i * 2 + 1] = 0.5; }
  g.setAttribute('color', new T.BufferAttribute(col, 3)); if (u != null) g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  return g;
}
function clean(g) { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) n.deleteAttribute(k); if (!n.attributes.uv) n.setAttribute('uv', new T.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); return n; }
function sideExtrude(pts, l, width, bevel, yScale = 1) {
  const s = new T.Shape(); pts.forEach(([z, y], i) => (i ? s.lineTo(z * l, y * yScale) : s.moveTo(z * l, y * yScale)));
  const g = new T.ExtrudeGeometry(s, { depth: Math.max(0.05, width - 2 * bevel), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, -Math.max(0.05, width - 2 * bevel) / 2); g.rotateY(-Math.PI / 2); return g;
}
function bodyShape(pts, l, wr, zf, zr) {
  // same as sideExtrude's outline but with round wheel arches cut from the sill
  const s = new T.Shape(); const P = pts.map(([z, y]) => [z * l, y]);
  s.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) s.lineTo(P[i][0], P[i][1]);
  const ra = wr + 0.07, y0 = P[0][1];
  s.lineTo(zf + ra, y0); s.absarc(zf, wr, ra, 0, Math.PI, false); s.lineTo(zr + ra, y0); s.absarc(zr, wr, ra, 0, Math.PI, false); s.lineTo(P[0][0], y0);
  return s;
}
const carCache2 = new Map();
function carParts(type) {
  if (carCache2.has(type)) return carCache2.get(type);
  const t = VTYPES[type], L = t.L, W = t.W, H = t.H, l = L / 2, bus = t.kind === 'bus';
  const prof = PROFILES[bus ? 'bus' : t.kind === 'sedan' ? 'sedan' : t.kind], wr = bus ? 0.5 : t.kind === 'pickup' ? 0.38 : 0.31;
  const zf = l - (bus ? 2.2 : Math.max(0.7, L * 0.18)), zr = -l + (bus ? 2.8 : Math.max(0.75, L * 0.19));
  const paint = [], dark = [], light = [], accent = [];
  // body
  {
    const yS = bus ? H : 1, pts = prof.body.map(([z, y]) => [z, y * yS]);
    const s = bodyShape(pts, l, wr, zf, zr), bev = bus ? 0.06 : 0.09;
    const g = new T.ExtrudeGeometry(s, { depth: W - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 10 });
    g.translate(0, 0, -(W - 2 * bev) / 2); g.rotateY(-Math.PI / 2); paint.push(g);
  }
  if (!bus) {
    const cabH = H, cab = prof.cab.map(([z, y]) => [z, y === 1 ? cabH : y]);
    const cw = W * 0.84, cb = 0.06, cg = sideExtrude(cab, l, cw, cb); (t.taxi ? accent : paint).push(cg);
    // windows: side panes and the front and rear glass, a hair outside the cabin
    const inset = cab.map(([z, y], i) => { const cz = (cab[0][0] + cab[3][0]) / 2 * l, cy = (cab[0][1] + cabH) / 2; return [lerp(z * l, cz, 0.1), lerp(y, cy, 0.16)]; });
    for (const side of [1, -1]) {
      const s = new T.Shape(); inset.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
      const g = new T.ShapeGeometry(s); g.rotateY(-Math.PI / 2 * side); g.translate(side * (cw / 2 + cb + 0.004), 0, 0);
      if (side < 0) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -p.getZ(i)); }
      dark.push(colored(clean(g), '#0e1820', UV_GLASS));
    }
    const pane = (z0, y0, z1, y1, out) => {
      // a glass quad lying on the sloped windscreen face, pushed out past the rounded edge
      const dz = z1 - z0, dy = y1 - y0, len = Math.hypot(dz, dy), nz = out * dy / len, ny = -out * dz / len, o = cb + 0.012, k = 0.06, hw = cw * 0.47;
      const A = [z0 + dz * k + nz * o, y0 + dy * k + ny * o], B = [z1 - dz * k + nz * o, y1 - dy * k + ny * o];
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-hw, A[1], A[0], hw, A[1], A[0], hw, B[1], B[0], -hw, B[1], B[0]], 3));
      g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('uv', new T.Float32BufferAttribute(new Array(8).fill(0), 2)); g.computeVertexNormals();
      dark.push(colored(clean(g), '#0e1820', UV_GLASS));
    };
    pane(cab[3][0] * l, cab[3][1], cab[2][0] * l, cabH, 1); pane(cab[0][0] * l, cab[0][1], cab[1][0] * l, cabH, -1);
    if (t.kind === 'pickup') { const bed = new T.BoxGeometry(W * 0.86, 0.06, (cab[0][0] * l) - (-l) - 0.25); bed.translate(0, 0.96, (-l + cab[0][0] * l) / 2); dark.push(colored(clean(bed), '#1c1c1c', UV_RUBBER)); }
  } else {
    // colectivo: window band, windscreen, destination board frame and an accent sill
    const band = (y0, y1) => { for (const side of [1, -1]) { const g = new T.PlaneGeometry(L * 0.94, y1 - y0); g.rotateY(side * Math.PI / 2); g.translate(side * (W / 2 + 0.008), (y0 + y1) / 2, -0.1); dark.push(colored(clean(g), '#0f1a22', UV_GLASS)); } };
    band(1.6, 2.6); const ws = new T.PlaneGeometry(W * 0.9, 1.5); ws.translate(0, 1.95, l + 0.01); dark.push(colored(clean(ws), '#0f1a22', UV_GLASS));
    const sill = new T.BoxGeometry(W * 1.01, 0.3, L * 0.995); sill.translate(0, 0.62, 0); accent.push(sill);
    const roof = new T.BoxGeometry(W * 0.99, 0.12, L * 0.97); roof.translate(0, H - 0.02, 0); accent.push(roof);
  }
  // wheels
  for (const z of [zf, zr]) for (const side of [1, -1]) {
    const tire = new T.CylinderGeometry(wr, wr, bus ? 0.32 : 0.23, 20); tire.rotateZ(Math.PI / 2); tire.translate(side * (W / 2 - 0.16), wr, z); dark.push(colored(clean(tire), '#121212', UV_RUBBER));
    const rim = new T.CylinderGeometry(wr * 0.62, wr * 0.62, bus ? 0.33 : 0.24, 14); rim.rotateZ(Math.PI / 2); rim.translate(side * (W / 2 - 0.155), wr, z); dark.push(colored(clean(rim), '#6f7478', UV_CHROME));
  }
  // bumpers, grille, lights, plates
  const chromeB = ['small', 'sedan'].includes(t.kind) && !t.taxi && !t.police && type !== 'gol';
  for (const s of [1, -1]) {
    const b = new T.BoxGeometry(W * 0.98, 0.14, 0.16); b.translate(0, bus ? 0.5 : 0.4, s * (l + 0.02)); dark.push(colored(clean(b), chromeB ? '#9a9fa3' : '#1a1a1a', chromeB ? UV_CHROME : UV_RUBBER));
    const p = new T.PlaneGeometry(0.42, 0.13); const pl = p.attributes.uv, k = Math.floor(Math.random() * 8), u0 = (k % 4) / 4, v0 = 1 - (Math.floor(k / 4) + 1) / 2;
    for (let i = 0; i < pl.count; i++) pl.setXY(i, u0 + pl.getX(i) / 4, v0 + 0.5 - (94 - pl.getY(i) * 60) / 256);
    if (s < 0) p.rotateY(Math.PI); p.translate(0, bus ? 0.75 : 0.56, s * (l + 0.11));
    light.plate = light.plate || []; light.plate.push(clean(p));
  }
  const ly = bus ? 0.8 : (prof.body.find(p => p[0] === 1)?.[1] || 0.6) * 0.95 + 0.05;
  for (const x of [1, -1]) {
    const hl = new T.BoxGeometry(bus ? 0.36 : 0.3, bus ? 0.2 : 0.12, 0.05); hl.translate(x * W * 0.33, ly, l + 0.04); light.push(colored(clean(hl), '#fff6dc'));
    const tl = new T.BoxGeometry(bus ? 0.3 : 0.26, bus ? 0.32 : 0.12, 0.05); tl.translate(x * W * 0.36, bus ? 0.95 : ly + 0.02, -l - 0.04); light.push(colored(clean(tl), '#d0141a'));
  }
  if (!bus) { const gr = new T.BoxGeometry(W * 0.4, 0.12, 0.04); gr.translate(0, ly - 0.02, l + 0.03); dark.push(colored(clean(gr), '#151515', UV_RUBBER)); }
  if (t.taxi) { const sign = new T.BoxGeometry(0.55, 0.16, 0.22); sign.translate(0, H + 0.12, 0); light.push(colored(clean(sign), '#ffe9a8')); }
  let red = null, blue = null;
  if (t.police) {
    const stripe = new T.BoxGeometry(W * 1.012, 0.16, L * 0.82); stripe.translate(0, 0.62, 0); accent.push(stripe);
    const bar = new T.BoxGeometry(W * 0.7, 0.08, 0.3); bar.translate(0, H + 0.08, 0); dark.push(colored(clean(bar), '#1a1a1a', UV_RUBBER));
    red = new T.BoxGeometry(W * 0.3, 0.12, 0.26); red.translate(W * 0.2, H + 0.17, 0); red = colored(clean(red), '#ff1a1a');
    blue = new T.BoxGeometry(W * 0.3, 0.12, 0.26); blue.translate(-W * 0.2, H + 0.17, 0); blue = colored(clean(blue), '#1a4dff');
  }
  const merge = list => list.length ? BufferGeometryUtils.mergeGeometries(list.map(clean), false) : null;
  const res = { paint: merge(paint), dark: merge(dark), light: merge(light), accent: merge(accent), plates: merge(light.plate || []), red, blue };
  for (const k of Object.keys(res)) if (res[k]) res[k].computeBoundingSphere();
  carCache2.set(type, res); return res;
}
