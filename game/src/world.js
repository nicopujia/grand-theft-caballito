// ---------- world: textures, geometry, collision, road graph ----------
const T = THREE;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R0 = rng(1234);
const pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length)];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
function lin(hex) { const c = new T.Color(hex); return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)]; }
function shade(c, f) { return [clamp(Math.round(c[0] * f), 0, 255), clamp(Math.round(c[1] * f), 0, 255), clamp(Math.round(c[2] * f), 0, 255)]; }

// Growable geometry builder: position f32, normal i8, uv f32, color u8, atlas u8
class Geo {
  constructor(atlas = false) { this.p = []; this.n = []; this.u = []; this.c = []; this.a = atlas ? [] : null; this.i = []; this.v = 0; }
  vert(x, y, z, nx, ny, nz, u, v, col, at) {
    this.p.push(x, y, z); this.n.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127));
    this.u.push(u, v); this.c.push(col[0], col[1], col[2]);
    if (this.a) this.a.push(at ? at[0] : 0, at ? at[1] : 0);
    return this.v++;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  box(cx, cy, cz, sx, sy, sz, col, rotY = 0) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2, cs = Math.cos(rotY), sn = Math.sin(rotY);
    const P = (x, y, z) => [cx + x * cs + z * sn, cy + y, cz - x * sn + z * cs];
    const N = (x, y, z) => [x * cs + z * sn, y, -x * sn + z * cs];
    const faces = [
      [[1, 0, 0], [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]]],
      [[-1, 0, 0], [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]]],
      [[0, 1, 0], [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]]],
      [[0, -1, 0], [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]]],
      [[0, 0, 1], [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]]],
      [[0, 0, -1], [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]]],
    ];
    for (const [n, vs] of faces) {
      const nn = N(...n);
      const ids = vs.map(v => { const p = P(...v); return this.vert(p[0], p[1], p[2], nn[0], nn[1], nn[2], 0, 0, col); });
      this.quad(ids[0], ids[1], ids[2], ids[3]);
    }
  }
  geom(g, mat, col) { // append a THREE geometry transformed by matrix4
    const pos = g.attributes.position, nor = g.attributes.normal, idx = g.index;
    const v = new T.Vector3(), nm = new T.Matrix3().getNormalMatrix(mat), base = this.v;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mat);
      const n = new T.Vector3().fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      this.vert(v.x, v.y, v.z, n.x, n.y, n.z, 0, 0, col);
    }
    if (idx) for (let i = 0; i < idx.count; i++) this.i.push(base + idx.getX(i));
    else for (let i = 0; i < pos.count; i++) this.i.push(base + i);
  }
  build() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new T.BufferAttribute(new Int8Array(this.n), 3, true));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new T.BufferAttribute(new Uint8Array(this.c), 3, true));
    if (this.a) g.setAttribute('atlas', new T.BufferAttribute(new Uint8Array(this.a), 2, false));
    g.setIndex(this.v > 65535 ? new T.Uint32BufferAttribute(this.i, 1) : new T.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// ---------- procedural textures ----------
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function noise(ctx, x, y, w, h, amt, r) {
  const id = ctx.getImageData(x, y, w, h), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  ctx.putImageData(id, x, y);
}
function tileTex(size, draw, rep) {
  const c = canvas(size, size), g = c.getContext('2d'); draw(g, size);
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; t.colorSpace = T.SRGBColorSpace;
  if (rep) t.repeat.set(rep, rep);
  return t;
}
const sidewalkTex = () => tileTex(256, (g, s) => {
  const r = rng(5); g.fillStyle = '#8c877d'; g.fillRect(0, 0, s, s);
  for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
    const x = tx * 128, y = ty * 128; g.fillStyle = '#bdb6a8'; g.fillRect(x + 3, y + 3, 122, 122);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { g.fillStyle = '#c9c3b6'; g.fillRect(x + 10 + i * 38, y + 10 + j * 38, 32, 32); g.fillStyle = '#a49d90'; g.fillRect(x + 10 + i * 38, y + 40 + j * 38, 32, 2); }
  }
  noise(g, 0, 0, s, s, 18, r);
});
const asphaltTex = () => tileTex(512, (g, s) => {
  const r = rng(9); g.fillStyle = '#47484a'; g.fillRect(0, 0, s, s);
  for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '20,20,22' : '90,90,92'},${0.05 + r() * 0.08})`; g.beginPath(); g.ellipse(r() * s, r() * s, 10 + r() * 60, 6 + r() * 30, r() * 3, 0, 7); g.fill(); }
  noise(g, 0, 0, s, s, 26, r);
});
const grassTex = () => tileTex(256, (g, s) => {
  const r = rng(11); g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
  for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,30,0' : '255,255,200'},${r() * 0.12})`; g.fillRect(r() * s, r() * s, 2 + r() * 6, 2 + r() * 6); }
  noise(g, 0, 0, s, s, 30, r);
});

// ---------- collision grid ----------
class Grid {
  constructor(minX, minZ, maxX, maxZ, cell) {
    this.minX = minX; this.minZ = minZ; this.cell = cell;
    this.nx = Math.ceil((maxX - minX) / cell) + 1; this.nz = Math.ceil((maxZ - minZ) / cell) + 1;
    this.cells = new Array(this.nx * this.nz);
    this.seg = []; this.segH = []; this.circ = [];
  }
  ci(x, z) { return [Math.floor((x - this.minX) / this.cell), Math.floor((z - this.minZ) / this.cell)]; }
  put(i0, j0, i1, j1, v) {
    for (let j = Math.max(0, j0); j <= Math.min(this.nz - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(this.nx - 1, i1); i++) {
      const k = j * this.nx + i; (this.cells[k] || (this.cells[k] = [])).push(v);
    }
  }
  addSeg(ax, az, bx, bz, h = 99) {
    const id = this.seg.length / 4; this.seg.push(ax, az, bx, bz); this.segH.push(h);
    const [i0, j0] = this.ci(Math.min(ax, bx), Math.min(az, bz)), [i1, j1] = this.ci(Math.max(ax, bx), Math.max(az, bz));
    this.put(i0, j0, i1, j1, id);
  }
  addCirc(x, z, r) {
    const id = -1 - this.circ.length / 3; this.circ.push(x, z, r);
    const [i0, j0] = this.ci(x - r, z - r), [i1, j1] = this.ci(x + r, z + r); this.put(i0, j0, i1, j1, id);
  }
  // push a circle out of walls; returns {x,z,nx,nz,hit}
  resolve(x, z, r, out) {
    out.hit = false; out.nx = 0; out.nz = 0;
    const s = this.seg, c = this.circ;
    for (let it = 0; it < 3; it++) {
      let moved = false;
      const [i0, j0] = this.ci(x - r, z - r), [i1, j1] = this.ci(x + r, z + r);
      for (let j = Math.max(0, j0); j <= Math.min(this.nz - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(this.nx - 1, i1); i++) {
        const cell = this.cells[j * this.nx + i]; if (!cell) continue;
        for (let q = 0; q < cell.length; q++) {
          const id = cell[q]; let px, pz, rr = r;
          if (id >= 0) {
            const o = id * 4, ax = s[o], az = s[o + 1], bx = s[o + 2], bz = s[o + 3];
            const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
            let t = L2 > 0 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
            px = ax + dx * t; pz = az + dz * t;
          } else { const o = (-1 - id) * 3; px = c[o]; pz = c[o + 1]; rr = r + c[o + 2]; }
          const ex = x - px, ez = z - pz, d2 = ex * ex + ez * ez;
          if (d2 < rr * rr && d2 > 1e-10) {
            const d = Math.sqrt(d2), push = rr - d; x += ex / d * push; z += ez / d * push;
            out.nx += ex / d; out.nz += ez / d; out.hit = true; moved = true;
          }
        }
      }
      if (!moved) break;
    }
    const nl = Math.hypot(out.nx, out.nz); if (nl > 0) { out.nx /= nl; out.nz /= nl; }
    out.x = x; out.z = z; return out;
  }
  // segment test for camera: returns smallest t in [0,1] along a->b that hits a wall
  ray(ax, az, bx, bz, y0 = 0, y1 = 0) {
    let best = 1; const s = this.seg, H = this.segH;
    const [i0, j0] = this.ci(Math.min(ax, bx), Math.min(az, bz)), [i1, j1] = this.ci(Math.max(ax, bx), Math.max(az, bz));
    for (let j = Math.max(0, j0); j <= Math.min(this.nz - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(this.nx - 1, i1); i++) {
      const cell = this.cells[j * this.nx + i]; if (!cell) continue;
      for (const id of cell) {
        if (id < 0) continue; const o = id * 4;
        const t = segInt(ax, az, bx, bz, s[o], s[o + 1], s[o + 2], s[o + 3]); if (t < best && H[id] > y0 + (y1 - y0) * t) best = t;
      }
    }
    return best;
  }
}
function segInt(ax, az, bx, bz, cx, cz, dx, dz) {
  const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz, den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return 1;
  const t = ((cx - ax) * sz - (cz - az) * sx) / den, u = ((cx - ax) * rz - (cz - az) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : 1;
}
function pointInPoly(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], zi = pts[i][1], xj = pts[j][0], zj = pts[j][1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) inside = !inside;
  }
  return inside;
}

// ---------- the world ----------
async function buildWorld(city, bin, scene, progress, ASSETS) {
  const W = { city };
  const [bx0, by0, bx1, by1] = city.bounds;
  W.minX = bx0 - 80; W.maxX = bx1 + 80; W.minZ = -by1 - 80; W.maxZ = -by0 + 80;
  const grid = W.grid = new Grid(W.minX, W.minZ, W.maxX, W.maxZ, 16);
  const yieldUI = () => new Promise(r => setTimeout(r, 0));
  const toW = p => p.map(([x, y]) => [x, -y]);

  // ground raster (1 m): 1 = raised sidewalk block
  {
    const w = Math.ceil(W.maxX - W.minX), h = Math.ceil(W.maxZ - W.minZ), c = canvas(w, h), g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff';
    city.blocks.forEach((b, i) => {
      g.beginPath();
      const ring = (pts) => { pts.forEach(([x, y], k) => { const px = x - W.minX, pz = -y - W.minZ; k ? g.lineTo(px, pz) : g.moveTo(px, pz); }); g.closePath(); };
      ring(b); (city.blockHoles[i] || []).forEach(ring); g.fill('evenodd');
    });
    const d = g.getImageData(0, 0, w, h).data, ras = new Uint8Array(w * h);
    for (let i = 0; i < ras.length; i++) ras[i] = d[i * 4] > 127 ? 1 : 0;
    W.ras = ras; W.rw = w; W.rh = h;
  }
  W.ground = (x, z) => {
    const i = Math.floor(x - W.minX), j = Math.floor(z - W.minZ);
    if (i < 0 || j < 0 || i >= W.rw || j >= W.rh) return 0;
    return W.ras[j * W.rw + i] ? 0.16 : 0;
  };
  progress(0.08, 'Poniendo las veredas');
  await yieldUI();

  // ---- materials
  const atlas = makeAtlas(ASSETS.img);
  W.atlas = atlas;
  const bMat = W.bMat = new T.MeshStandardMaterial({ map: atlas.tex, normalMap: atlas.nor, roughnessMap: atlas.orm, metalnessMap: atlas.orm, emissiveMap: atlas.emi, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughness: 1, metalness: 1 });
  bMat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 atlas;\nvarying vec2 vAtlas;\nvarying vec2 vRawUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvAtlas = vec2(atlas.x * 0.25, 0.75 - atlas.y * 0.25); vRawUv = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vAtlas;\nvarying vec2 vRawUv;')
      .replace('void main() {', 'void main() {\n  vec2 aUv = vAtlas + 0.0015 + fract(vRawUv) * 0.247; vec2 gdx = dFdx(vRawUv) * 0.247, gdy = dFdy(vRawUv) * 0.247;')
      .replace('#include <map_fragment>', 'diffuseColor *= textureGrad(map, aUv, gdx, gdy);')
      .replace('#include <roughnessmap_fragment>', 'vec4 ormTex = textureGrad(roughnessMap, aUv, gdx, gdy); float roughnessFactor = roughness * ormTex.g;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * ormTex.b;')
      .replace('#include <normal_fragment_maps>', 'vec3 mapN = textureGrad(normalMap, aUv, gdx, gdy).xyz * 2.0 - 1.0; mapN.xy *= normalScale; normal = normalize(tbn * mapN);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= textureGrad(emissiveMap, aUv, gdx, gdy).rgb;');
  };
  const TX = ASSETS.tex, rep = (t, s) => { t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; if (s) t.repeat.set(s, s); return t; };
  const swTex = sidewalkTex(), swNor = rep(new T.CanvasTexture(normalFromCanvas(swTex.image, 3))); swNor.colorSpace = T.NoColorSpace;
  const swMat = new T.MeshStandardMaterial({ map: swTex, normalMap: swNor, vertexColors: true, roughness: 0.82 });
  const grMat = new T.MeshStandardMaterial({ map: rep(TX.grass_diff), normalMap: rep(TX.grass_nor), vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const mkMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  W.mats = { swMat, grMat, mkMat };

  // ---- asphalt ground
  {
    const gw = W.maxX - W.minX + 2400, gh = W.maxZ - W.minZ + 2400;
    const gg = new T.PlaneGeometry(gw, gh); gg.rotateX(-Math.PI / 2);
    const k = gw / 3.2, rs = t => { rep(t); t.repeat.set(k, gh / 3.2); return t; };
    const m = new T.Mesh(gg, new T.MeshStandardMaterial({ map: rs(TX.asphalt_01_diff), normalMap: rs(TX.asphalt_01_nor), roughnessMap: rs(TX.asphalt_01_rough), color: 0xb8b8b8, normalScale: new T.Vector2(0.8, 0.8) })); m.position.set((W.minX + W.maxX) / 2, 0, (W.minZ + W.maxZ) / 2);
    m.receiveShadow = true; scene.add(m);
  }

  // ---- extrude helper
  const UP = [0, 1, 0];
  function flat(G, ring, holes, y, col, uvs, at) {
    const contour = ring.map(([x, z]) => new T.Vector2(x, z)), hs = (holes || []).map(h => h.map(([x, z]) => new T.Vector2(x, z)));
    let faces; try { faces = T.ShapeUtils.triangulateShape(contour, hs); } catch (e) { return; }
    const all = ring.concat(...(holes || [])), base = G.v;
    for (const [x, z] of all) G.vert(x, y, z, 0, 1, 0, x * uvs, z * uvs, col, at);
    for (const f of faces) {
      const [a, b, c] = f, A = all[a], B = all[b], C = all[c];
      const cy = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);
      if (cy >= 0) G.tri(base + a, base + b, base + c); else G.tri(base + a, base + c, base + b);
    }
  }
  function area2(ring) { let A = 0; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; A += p[0] * q[1] - q[0] * p[1]; } return A; }
  function walls(G, ring, y0, y1, col, outward, uvFn, at) {
    const sg = (area2(ring) > 0 ? 1 : -1) * (outward ? 1 : -1);
    let acc = 0;
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
      if (L < 0.02) continue;
      const nx = sg * dz / L, nz = -sg * dx / L;
      const [u0, u1, v0, v1] = uvFn ? uvFn(acc, acc + L, y0, y1) : [0, 0, 0, 0];
      const a0 = G.vert(ax, y0, az, nx, 0, nz, u0, v0, col, at), b0 = G.vert(bx, y0, bz, nx, 0, nz, u1, v0, col, at);
      const b1 = G.vert(bx, y1, bz, nx, 0, nz, u1, v1, col, at), a1 = G.vert(ax, y1, az, nx, 0, nz, u0, v1, col, at);
      if (sg > 0) G.quad(a0, a1, b1, b0); else G.quad(a0, b0, b1, a1);
      acc += L;
    }
  }
  W.flat = flat;

  // ---- sidewalk blocks
  {
    const G = new Geo(), col = lin('#ffffff'), curb = lin('#9c968c');
    city.blocks.forEach((b, i) => {
      const ring = toW(b), holes = (city.blockHoles[i] || []).map(toW);
      flat(G, ring, holes, 0.16, col, 1 / 1.6);
      walls(G, ring, 0, 0.16, curb, true, null);
      holes.forEach(h => walls(G, h, 0, 0.16, curb, false, null));
    });
    const m = new T.Mesh(G.build(), swMat); m.receiveShadow = true; scene.add(m);
  }
  // ---- parks, pitches, water
  {
    const G = new Geo(), Gw = new Geo();
    const COL = [lin('#7fa75a'), lin('#d4bf8e'), lin('#5fae4c'), lin('#b5543c'), lin('#3f7fae')];
    const H = [0.18, 0.19, 0.19, 0.19, 0.2];
    for (const a of city.areas) {
      const ring = toW(a.p), holes = (a.h || []).map(toW);
      flat(a.k === 4 ? Gw : G, ring, holes, H[a.k], COL[a.k], 1 / 6);
    }
    const m = new T.Mesh(G.build(), grMat); m.receiveShadow = true; scene.add(m);
    const wn = rep(TX.waternormals); wn.repeat.set(0.08, 0.08);
    const wm = new T.Mesh(Gw.build(), new T.MeshPhysicalMaterial({ color: 0x2a4652, roughness: 0.04, metalness: 0.1, normalMap: wn, normalScale: new T.Vector2(0.35, 0.35), polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
    W.waterNormals = wn;
    wm.receiveShadow = true; scene.add(wm);
  }
  progress(0.12, 'Levantando 83.511 edificios');
  await yieldUI();

  // ---- buildings
  const dv = new DataView(bin), blds = [];
  for (let o = 0; o < bin.byteLength;) {
    const n = dv.getUint16(o, true), h = dv.getUint16(o + 2, true) / 10; o += 6;
    const ring = new Array(n);
    for (let i = 0; i < n; i++) { ring[i] = [dv.getInt16(o, true) / 10, -dv.getInt16(o + 2, true) / 10]; o += 4; }
    const fl = new Uint8Array(bin, o, n); o += n + (n % 2);
    blds.push({ ring, h, fl });
  }
  W.buildingCount = blds.length;
  const HOUSE_C = ['#efe6d6', '#e8dcc4', '#d9c7a7', '#e3cfb0', '#d8b7a0', '#cfc6b8', '#e6d3c3', '#f1e9dc', '#c9b79c', '#dba57f', '#c7d1c3', '#e7c785', '#d7b9b0', '#b9c7cf'].map(lin);
  const APT_C = ['#ece7de', '#e2ddd3', '#d6d2ca', '#cfc9bd', '#e9e1d2', '#c8beb0', '#e2d6c6', '#d4cfc6', '#bfb8ab', '#ddd3c0', '#f0ece4'].map(lin);
  const PARTY_C = ['#c4bcae', '#b7ae9f', '#cfc7b8', '#aaa294', '#d1c2a8', '#bfb5a0'].map(lin);
  const ROOF_C = ['#9a9893', '#b9b7b0', '#8a8781', '#c8c8c4', '#7d7b77'].map(lin);
  const WHITE = [255, 255, 255];
  const CH = 250, chunks = new Map(), tanks = [], tankBoxes = [];
  const rb = rng(2024);
  // pick a facade style the way Caballito actually mixes them, by height
  const styleFor = (h, r) => {
    if (h < 9) return r < 0.5 ? TILES.HOUSE : r < 0.85 ? TILES.HMOD : TILES.STONE;
    if (h <= 25) return r < 0.34 ? TILES.CLASSIC : r < 0.68 ? TILES.BRICK : TILES.APT;
    if (h <= 45) return r < 0.45 ? TILES.BRICK : r < 0.9 ? TILES.APT : TILES.CLASSIC;
    return r < 0.55 ? TILES.APT : TILES.GLASS;
  };
  for (let bi = 0; bi < blds.length; bi++) {
    const b = blds[bi], ring = b.ring, h = b.h, n = ring.length;
    let cx = 0, cz = 0; for (const p of ring) { cx += p[0]; cz += p[1]; } cx /= n; cz /= n;
    const key = Math.floor(cx / CH) + ',' + Math.floor(cz / CH);
    let G = chunks.get(key); if (!G) { G = new Geo(true); chunks.set(key, G); }
    const r = rb(), r2 = rb(), r3 = rb();
    const isHouse = h < 9, sty = styleFor(h, r3), at = tileAt(sty[0]);
    let wc = sty === TILES.BRICK || sty === TILES.GLASS || sty === TILES.STONE ? shade(WHITE, 0.88 + r2 * 0.12) : isHouse ? HOUSE_C[Math.floor(r * HOUSE_C.length)] : APT_C[Math.floor(r * APT_C.length)];
    if (wc !== WHITE) wc = shade(wc, 0.9 + r2 * 0.12);
    const pc = PARTY_C[Math.floor(r2 * PARTY_C.length)], partyBrick = h < 22 && r < 0.3, mural = h > 12 && r2 < 0.07 ? (r < 0.5 ? TILES.MURA : TILES.MURB) : null;
    const lobby = !isHouse && sty !== TILES.GLASS;
    const sg = area2(ring) > 0 ? 1 : -1;
    let acc = 0, muralDone = false;
    for (let i = 0; i < n; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % n], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
      grid.addSeg(ax, az, bx, bz, h);
      if (L < 0.05) continue;
      const nx = sg * dz / L, nz = -sg * dx / L, f = b.fl[i];
      const wall = (y0, y1, col, t, u0, u1, v0, v1) => {
        const at = tileAt(t[0]);
        const a0 = G.vert(ax, y0, az, nx, 0, nz, u0, v0, col, at), b0 = G.vert(bx, y0, bz, nx, 0, nz, u1, v0, col, at);
        const b1 = G.vert(bx, y1, bz, nx, 0, nz, u1, v1, col, at), a1 = G.vert(ax, y1, az, nx, 0, nz, u0, v1, col, at);
        if (sg > 0) G.quad(a0, a1, b1, b0); else G.quad(a0, b0, b1, a1);
      };
      if (f & 1) {
        if (mural && !muralDone && L > 8) { wall(0, h, WHITE, mural, 0.001, 0.999, 0.001, 0.999); muralDone = true; }
        else if (partyBrick) wall(0, h, WHITE, TILES.BRICKC, acc / 4, (acc + L) / 4, 0, h / 4);
        else wall(0, h, pc, TILES.PLAIN, acc / 10, (acc + L) / 10, 0, h / 10);
      } else if ((f & 2) && h >= 3.5) {
        const sh = Math.min(4, h), st = (i + bi) % 3 ? TILES.SHOP : TILES.SHOPB;
        wall(0, sh, WHITE, st, acc / 20, (acc + L) / 20, 0, sh / 4 * 0.999);
        if (h > sh) wall(sh, h, wc, isHouse ? TILES.PLAIN : sty, acc / sty[1], (acc + L) / sty[1], (sh - 3.2) / sty[2], (h - 3.2) / sty[2]);
      } else if (lobby && h > 3.2) {
        wall(0, 3.2, WHITE, TILES.LOBBY, acc / 16, (acc + L) / 16, 0, 0.999);
        wall(3.2, h, wc, sty, acc / sty[1], (acc + L) / sty[1], 0, (h - 3.2) / sty[2]);
      } else wall(0, h, wc, sty, acc / sty[1], (acc + L) / sty[1], 0, h / sty[2]);
      acc += L;
    }
    const roof = isHouse ? (r2 < 0.45 ? TILES.ROOFR : r2 < 0.75 ? TILES.ROOFM : TILES.PLAIN) : (r2 < 0.4 ? TILES.ROOFM : TILES.PLAIN);
    const rc = roof === TILES.PLAIN ? ROOF_C[Math.floor(r * ROOF_C.length)] : shade(WHITE, 0.85 + r * 0.15);
    flat(G, ring, null, h, rc, 1 / (roof === TILES.ROOFR ? 4 : roof === TILES.ROOFM ? 6 : 10), tileAt(roof[0]));
    if (h > 6 && r2 < (isHouse ? 0.35 : 0.55) && pointInPoly(cx, cz, ring)) (isHouse ? tanks : tankBoxes).push([cx + (r - 0.5) * 2, h, cz + (r2 - 0.5) * 2, r]);
    if ((bi & 4095) === 4095) { progress(0.12 + 0.55 * bi / blds.length, 'Levantando 83.511 edificios'); await yieldUI(); }
  }
  for (const G of chunks.values()) {
    const m = new T.Mesh(G.build(), bMat); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  }
  // rooftop water tanks: black plastic tanks on houses, concrete tanks on apartments
  {
    const dummy = new T.Object3D();
    const cyl = new T.CylinderGeometry(0.55, 0.55, 1.3, 10); cyl.translate(0, 0.65, 0);
    const im = new T.InstancedMesh(cyl, new T.MeshStandardMaterial({ color: 0x1d1f20, roughness: 0.4 }), tanks.length);
    tanks.forEach((t, i) => { dummy.position.set(t[0], t[1], t[2]); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(0.8 + t[3] * 0.5); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
    im.castShadow = true; scene.add(im);
    const bx = new T.BoxGeometry(2.4, 2.2, 2.4); bx.translate(0, 1.1, 0);
    const im2 = new T.InstancedMesh(bx, new T.MeshStandardMaterial({ color: 0xc9c4ba, roughness: 0.9 }), tankBoxes.length);
    tankBoxes.forEach((t, i) => { dummy.position.set(t[0], t[1], t[2]); dummy.rotation.set(0, t[3] * 3, 0); dummy.scale.set(1 + t[3], 1, 1 + t[3] * 0.5); dummy.updateMatrix(); im2.setMatrixAt(i, dummy.matrix); });
    im2.castShadow = true; scene.add(im2);
  }
  progress(0.7, 'Pintando las calles');
  await yieldUI();

  // ---- road graph
  const roads = city.roads.map(r => ({ ...r, pts: toW(r.p), name: city.names[r.n] || '' }));
  W.roads = roads;
  const nodes = [], byId = new Map(), edges = [];
  for (const r of roads) {
    const ns = r.id.map((id, i) => {
      let nd = byId.get(id);
      if (!nd) { nd = { i: nodes.length, x: r.pts[i][0], z: r.pts[i][1], out: [], inc: [], und: [], deg: 0, sig: null }; byId.set(id, nd); nodes.push(nd); }
      return nd;
    });
    r.nodes = ns;
    for (let i = 0; i < ns.length - 1; i++) {
      const a = ns[i], b = ns[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z); if (L < 0.05) continue;
      const mk = (A, B) => { const e = { a: A, b: B, r, len: L, dx: (B.x - A.x) / L, dz: (B.z - A.z) / L, i: edges.length }; edges.push(e); A.out.push(e); B.inc.push(e); return e; };
      const ef = r.o >= 0 ? mk(a, b) : null, eb = r.o <= 0 ? mk(b, a) : null;
      if (ef && eb) { ef.rev = eb; eb.rev = ef; }
      a.und.push({ n: b, len: L }); b.und.push({ n: a, len: L }); a.deg++; b.deg++;
    }
  }
  W.nodes = nodes; W.edges = edges;
  // lanes: Argentina drives on the right; one-way streets park on the left
  for (const r of roads) {
    const w = r.w;
    if (r.o !== 0) { const park = r.c >= 4 ? 2.3 : 0, dw = Math.max(3, w - park), n = Math.max(1, Math.round(dw / 3.3)); r.lanes = n; r.laneOff = k => -w / 2 + park + (k + 0.5) * dw / n; r.park = park > 0; }
    else { const half = w / 2, n = Math.max(1, Math.round(half / 3.3)); r.lanes = n; r.laneOff = k => (k + 0.5) * half / n; r.park = false; }
    r.speed = [22, 17, 15, 13, 10, 6][r.c];
  }
  // node lookup grid
  W.nodeGrid = new Map();
  const NG = 40, nk = (x, z) => Math.floor(x / NG) + ',' + Math.floor(z / NG);
  for (const nd of nodes) { if (!nd.und.length) continue; const k = nk(nd.x, nd.z); (W.nodeGrid.get(k) || W.nodeGrid.set(k, []).get(k)).push(nd); }
  W.nearestNode = (x, z, needOut) => {
    let best = null, bd = 1e18;
    for (let rr = 0; rr < 4 && !best; rr++) {
      const ci = Math.floor(x / NG), cj = Math.floor(z / NG);
      for (let j = cj - rr - 1; j <= cj + rr + 1; j++) for (let i = ci - rr - 1; i <= ci + rr + 1; i++) {
        for (const nd of W.nodeGrid.get(i + ',' + j) || []) { if (needOut && !nd.out.length) continue; const d = (nd.x - x) ** 2 + (nd.z - z) ** 2; if (d < bd) { bd = d; best = nd; } }
      }
    }
    return best;
  };
  // road segment grid for street names
  W.segGrid = new Map(); const SG = 30;
  roads.forEach(r => {
    if (!r.name) return;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
      for (let j = Math.floor(Math.min(az, bz) / SG); j <= Math.floor(Math.max(az, bz) / SG); j++)
        for (let k = Math.floor(Math.min(ax, bx) / SG); k <= Math.floor(Math.max(ax, bx) / SG); k++) { const key = k + ',' + j; (W.segGrid.get(key) || W.segGrid.set(key, []).get(key)).push([ax, az, bx, bz, r]); }
    }
  });
  W.nearestRoad = (x, z, maxD = 25) => {
    let best = null, bd = maxD * maxD, bt = 0, bs = null;
    const ci = Math.floor(x / SG), cj = Math.floor(z / SG);
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) for (const s of W.segGrid.get(i + ',' + j) || []) {
      const [ax, az, bx, bz] = s, dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
      let t = L2 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0; t = clamp(t, 0, 1);
      const d = (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2; if (d < bd) { bd = d; best = s[4]; bt = t; bs = s; }
    }
    return best ? { road: best, seg: bs, t: bt, d: Math.sqrt(bd) } : null;
  };

  // ---- road markings, crosswalks
  {
    const G = new Geo(), white = lin('#e8e6df'), yellow = lin('#e2b33b'), Y = 0.025;
    const strip = (pts, off, width, col, dash, gap, trim0, trim1) => {
      let dist = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 0.1) continue;
        const ux = dx / L, uz = dz / L, rx = -uz, rz = ux;
        let s = 0;
        while (s < L) {
          const gd = dist + s; let s1;
          if (dash) { const ph = gd % (dash + gap); if (ph >= dash) { s += dash + gap - ph; continue; } s1 = Math.min(L, s + dash - ph); }
          else s1 = L;
          const g0 = dist + s, g1 = dist + s1;
          if (g1 > trim0 && g0 < trim1) {
            const t0 = Math.max(s, trim0 - dist), t1 = Math.min(s1, trim1 - dist);
            const ox = rx * off, oz = rz * off, hw = width / 2;
            const p = (t, side) => [ax + ux * t + ox + rx * hw * side, az + uz * t + oz + rz * hw * side];
            const A = p(t0, -1), B = p(t0, 1), C = p(t1, 1), D = p(t1, -1);
            const ids = [A, B, C, D].map(q => G.vert(q[0], Y, q[1], 0, 1, 0, 0, 0, col));
            G.quad(ids[0], ids[1], ids[2], ids[3]);
          }
          s = s1 + (dash ? 0 : 0); if (!dash) break;
        }
        dist += L;
      }
    };
    for (const r of roads) {
      if (r.c > 4) continue;
      const total = r.pts.reduce((a, p, i) => i ? a + Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1]) : 0, 0);
      const t0 = r.nodes[0].deg >= 3 ? 8 : 0, t1 = total - (r.nodes[r.nodes.length - 1].deg >= 3 ? 8 : 0);
      if (r.o === 0 && r.c <= 3) { strip(r.pts, 0.14, 0.12, yellow, 0, 0, t0, t1); strip(r.pts, -0.14, 0.12, yellow, 0, 0, t0, t1); for (let k = 1; k < r.lanes; k++) { const o = k * r.w / 2 / r.lanes; strip(r.pts, o, 0.12, white, 3, 5, t0, t1); strip(r.pts, -o, 0.12, white, 3, 5, t0, t1); } }
      else if (r.o !== 0 && r.c <= 3) for (let k = 1; k < r.lanes; k++) strip(r.pts, -r.w / 2 + k * r.w / r.lanes, 0.12, white, 3, 5, t0, t1);
      // crosswalks at intersections: zebra stripes across the street
      r.nodes.forEach((nd, i) => {
        if (nd.deg < 3) return;
        for (const dir of [-1, 1]) {
          const j = i + dir; if (j < 0 || j >= r.nodes.length) continue;
          const [ax, az] = r.pts[i], [bx, bz] = r.pts[j], L = Math.hypot(bx - ax, bz - az); if (L < 9) continue;
          const ux = (bx - ax) / L, uz = (bz - az) / L, rx = -uz, rz = ux, d0 = 5.2;
          for (let s = -r.w / 2 + 0.4; s < r.w / 2 - 0.3; s += 1.0) {
            const cx = ax + ux * d0 + rx * s, cz = az + uz * d0 + rz * s;
            const P = (a, b) => [cx + ux * a + rx * b, cz + uz * a + rz * b];
            const q = [P(-1.5, -0.25), P(-1.5, 0.25), P(1.5, 0.25), P(1.5, -0.25)].map(p => G.vert(p[0], Y, p[1], 0, 1, 0, 0, 0, white));
            G.quad(q[0], q[1], q[2], q[3]);
          }
        }
      });
    }
    // railway: ballast bed and rails; tram rails set in the street
    for (const rl of city.rails) {
      const pts = toW(rl.p);
      if (rl.k === 0) { stripY(G, pts, 0, 3.4, lin('#6e6457'), 0.2); stripY(G, pts, 0.72, 0.1, lin('#9aa0a6'), 0.32); stripY(G, pts, -0.72, 0.1, lin('#9aa0a6'), 0.32); }
      else { strip(pts, 0.72, 0.08, lin('#5d6166'), 0, 0, 0, 1e9); strip(pts, -0.72, 0.08, lin('#5d6166'), 0, 0, 0, 1e9); }
    }
    function stripY(G, pts, off, width, col, y) {
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue;
        const ux = (bx - ax) / L, uz = (bz - az) / L, rx = -uz, rz = ux, hw = width / 2;
        const q = [[ax + rx * (off - hw), az + rz * (off - hw)], [ax + rx * (off + hw), az + rz * (off + hw)], [bx + rx * (off + hw), bz + rz * (off + hw)], [bx + rx * (off - hw), bz + rz * (off - hw)]]
          .map(p => G.vert(p[0], y, p[1], 0, 1, 0, 0, 0, col));
        G.quad(q[0], q[1], q[2], q[3]);
      }
    }
    const m = new T.Mesh(G.build(), mkMat); m.receiveShadow = true; scene.add(m);
  }
  progress(0.8, 'Plantando 25.825 árboles');
  await yieldUI();

  // ---- trees: plane trees ("plátanos") with real bark and alpha-cut leaf canopies
  {
    const r = rng(31), TC = 400, VAR = 3, groups = new Map();
    for (const [x, y] of city.trees) { const z = -y, k = Math.floor(x / TC) + ',' + Math.floor(z / TC); (groups.get(k) || groups.set(k, []).get(k)).push([x, z, Math.floor(r() * VAR)]); grid.addCirc(x, z, 0.3); }
    // leaf cluster texture: hundreds of lobed leaves, denser in the middle
    const lc = canvas(512, 512), lg = lc.getContext('2d'), lr = rng(77);
    for (let k = 0; k < 1300; k++) {
      const a = lr() * 6.283, d = Math.pow(lr(), 0.75) * 205, x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d, s = 9 + lr() * 11, h = 85 + lr() * 35, l = 18 + lr() * 22 - d / 30;
      lg.save(); lg.translate(x, y); lg.rotate(lr() * 6.283); lg.fillStyle = `hsl(${h},${38 + lr() * 25}%,${Math.max(10, l)}%)`;
      lg.beginPath(); for (let p = 0; p < 5; p++) { const pa = p / 5 * 6.283; lg.ellipse(Math.cos(pa) * s * 0.45, Math.sin(pa) * s * 0.45, s * 0.55, s * 0.3, pa, 0, 6.283); } lg.fill(); lg.restore();
    }
    const leafTex = new T.CanvasTexture(lc); leafTex.colorSpace = T.SRGBColorSpace; leafTex.anisotropy = 4;
    const leafMat = new T.MeshStandardMaterial({ map: leafTex, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.8, emissive: 0x1a2a10, emissiveIntensity: 0.6 });
    const leafDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: leafTex, alphaTest: 0.5, side: T.DoubleSide });
    const barkMat = new T.MeshStandardMaterial({ map: rep(TX.bark_platanus_diff), normalMap: rep(TX.bark_platanus_nor), roughnessMap: rep(TX.bark_platanus_rough) });
    const variants = [];
    for (let v = 0; v < VAR; v++) {
      const vr = rng(100 + v), trunk = [], leaves = [], cy = 6.2 + vr() * 0.8, rx = 3.0 + vr() * 0.6, ryy = 2.3 + vr() * 0.4;
      const tg = new T.CylinderGeometry(0.15, 0.24, 4.4, 9, 1, true); tg.translate(0, 2.2, 0); const tu = tg.attributes.uv; for (let i = 0; i < tu.count; i++) tu.setXY(i, tu.getX(i) * 2, tu.getY(i) * 3); trunk.push(tg);
      for (let k = 0; k < 4; k++) {
        const az = k / 4 * 6.283 + vr(), bg = new T.CylinderGeometry(0.06, 0.12, 2.8, 6, 1, true); bg.translate(0, 1.4, 0); bg.rotateZ(0.55 + vr() * 0.25); bg.rotateY(az); bg.translate(0, 3.9, 0); trunk.push(bg);
      }
      for (let k = 0; k < 24; k++) {
        const u = vr() * 6.283, p = Math.acos(2 * vr() - 1), d = 0.35 + vr() * 0.6;
        const px = Math.sin(p) * Math.cos(u) * rx * d, py = Math.cos(p) * ryy * d, pz = Math.sin(p) * Math.sin(u) * rx * d;
        const card = new T.PlaneGeometry(2.9, 2.9); card.rotateX(vr() * 6.283); card.rotateY(vr() * 6.283); card.rotateZ(vr() * 6.283); card.translate(px, cy + py, pz);
        // soft, rounded lighting: normals point out from the crown's centre
        const pp = card.attributes.position, nn = card.attributes.normal;
        for (let i = 0; i < pp.count; i++) { const n = new T.Vector3(pp.getX(i), pp.getY(i) - cy + 0.8, pp.getZ(i)).normalize(); nn.setXYZ(i, n.x, n.y, n.z); }
        leaves.push(card);
      }
      variants.push({ trunk: BufferGeometryUtils.mergeGeometries(trunk.map(g => g.index ? g.toNonIndexed() : g)), leaves: BufferGeometryUtils.mergeGeometries(leaves.map(g => g.index ? g.toNonIndexed() : g)) });
    }
    const d = new T.Object3D(), tint = new T.Color();
    for (const list of groups.values()) for (let v = 0; v < VAR; v++) {
      const sub = list.filter(t => t[2] === v); if (!sub.length) continue;
      const tm = new T.InstancedMesh(variants[v].trunk, barkMat, sub.length), lm = new T.InstancedMesh(variants[v].leaves, leafMat, sub.length);
      sub.forEach(([x, z], i) => {
        const s = 0.75 + r() * 0.5; d.position.set(x, W.ground(x, z), z); d.rotation.set(0, r() * 6.283, 0); d.scale.set(s, s * (0.9 + r() * 0.25), s); d.updateMatrix();
        tm.setMatrixAt(i, d.matrix); lm.setMatrixAt(i, d.matrix); lm.setColorAt(i, tint.setHSL(0.24 + r() * 0.06, 0.25 + r() * 0.2, 0.42 + r() * 0.16));
      });
      tm.computeBoundingSphere(); lm.computeBoundingSphere(); tm.castShadow = lm.castShadow = true; lm.receiveShadow = tm.receiveShadow = true; lm.customDepthMaterial = leafDepth; lm.userData.noAO = true;
      scene.add(tm, lm);
    }
  }
  // ---- street lamps every ~32 m, alternating sides; light pools show at night
  {
    const r = rng(57), spots = [];
    for (const rd of roads) {
      if (rd.c > 4) continue;
      let side = 1, carry = r() * 30;
      for (let i = 0; i < rd.pts.length - 1; i++) {
        const [ax, az] = rd.pts[i], [bx, bz] = rd.pts[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 1) continue;
        const ux = (bx - ax) / L, uz = (bz - az) / L;
        for (let s = carry; s < L; s += 32) {
          const o = (rd.w / 2 + 0.45) * side, x = ax + ux * s - uz * o, z = az + uz * s + ux * o;
          if (W.ground(x, z) > 0) { const q = grid.resolve(x, z, 0.3, {}); if (Math.hypot(q.x - x, q.z - z) < 0.05) spots.push([x, z, Math.atan2(-uz * side, ux * side)]); }
          side = rd.c <= 2 ? side : -side;
        }
        carry = (carry - L) % 32; if (carry < 0) carry += 32;
      }
    }
    const pole = new T.CylinderGeometry(0.06, 0.09, 6.2, 6); pole.translate(0, 3.1, 0);
    const arm = new T.BoxGeometry(0.08, 0.08, 1.6); arm.translate(0, 6.15, -0.75);
    const headG = new T.BoxGeometry(0.34, 0.14, 0.6); headG.translate(0, 6.05, -1.5);
    const poolC = canvas(128, 128), pg = poolC.getContext('2d'), grd = pg.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,214,150,0.55)'); grd.addColorStop(0.5, 'rgba(255,190,120,0.18)'); grd.addColorStop(1, 'rgba(255,180,110,0)'); pg.fillStyle = grd; pg.fillRect(0, 0, 128, 128);
    const poolG = new T.PlaneGeometry(14, 14); poolG.rotateX(-Math.PI / 2); poolG.translate(0, 0.05, -1.5);
    const poleM = new T.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.5, metalness: 0.6 }), headM = W.lampHeadMat = new T.MeshBasicMaterial({ color: 0x777777 });
    const poolM = W.poolMat = new T.MeshBasicMaterial({ map: new T.CanvasTexture(poolC), transparent: true, depthWrite: false, blending: T.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    const LC = 500, groups = new Map(), d = new T.Object3D();
    for (const s of spots) { const k = Math.floor(s[0] / LC) + ',' + Math.floor(s[1] / LC); (groups.get(k) || groups.set(k, []).get(k)).push(s); grid.addCirc(s[0], s[1], 0.12); }
    W.pools = [];
    for (const list of groups.values()) {
      const meshes = [new T.InstancedMesh(pole, poleM, list.length), new T.InstancedMesh(arm, poleM, list.length), new T.InstancedMesh(headG, headM, list.length), new T.InstancedMesh(poolG, poolM, list.length)];
      list.forEach(([x, z, yaw], i) => { d.position.set(x, 0.16, z); d.rotation.set(0, yaw, 0); d.updateMatrix(); for (const m of meshes) m.setMatrixAt(i, d.matrix); });
      meshes.forEach(m => m.computeBoundingSphere()); meshes[0].castShadow = true;
      meshes[3].visible = false; meshes[3].renderOrder = 2; meshes[3].userData.noAO = true; W.pools.push(meshes[3]);
      scene.add(...meshes);
    }
    W.lampCount = spots.length;
  }
  progress(0.88, 'Colgando los semáforos');
  await yieldUI();

  // ---- traffic signals
  {
    const sigNodes = [];
    for (const [x, y] of city.signals) {
      const nd = W.nearestNode(x, -y); if (!nd || Math.hypot(nd.x - x, nd.z + y) > 6 || nd.sig) continue;
      if (!nd.inc.length) continue;
      const e0 = nd.und[0]; const axis = Math.atan2(e0.n.x - nd.x, e0.n.z - nd.z);
      nd.sig = { axis, off: R0() * 30 }; sigNodes.push(nd);
    }
    W.sigNodes = sigNodes;
    W.sigGroup = (nd, e) => (Math.abs(Math.sin(Math.atan2(e.dx, e.dz) - nd.sig.axis)) > 0.7 ? 1 : 0);
    // 30 s cycle: group 0 green 0-12, amber 12-15; group 1 green 15-27, amber 27-30
    W.sigState = (nd, g, t) => { const c = (t + nd.sig.off) % 30, p = g ? (c + 15) % 30 : c; return p < 12 ? 0 : p < 15 ? 1 : 2; };
    const heads = [];
    for (const nd of sigNodes) for (const e of nd.inc) {
      const r = e.r, back = Math.max(6, r.w / 2 + 2.5), side = r.w / 2 + 0.7;
      const x = nd.x - e.dx * back - e.dz * side, z = nd.z - e.dz * back + e.dx * side;
      heads.push({ nd, e, x, z, yaw: Math.atan2(-e.dx, -e.dz), g: W.sigGroup(nd, e) });
    }
    const poleG = new T.CylinderGeometry(0.07, 0.09, 3.6, 6); poleG.translate(0, 1.8, 0);
    const headG = new T.BoxGeometry(0.34, 0.95, 0.26); headG.translate(0, 3.4, 0);
    const lampG = new T.SphereGeometry(0.1, 8, 6);
    const poles = new T.InstancedMesh(poleG, new T.MeshStandardMaterial({ color: 0x2e2f31, roughness: 0.5, metalness: 0.5 }), heads.length);
    const hb = new T.InstancedMesh(headG, new T.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.6 }), heads.length);
    const lamps = new T.InstancedMesh(lampG, new T.MeshBasicMaterial(), heads.length * 3);
    const d = new T.Object3D();
    heads.forEach((h, i) => {
      d.position.set(h.x, 0.16, h.z); d.rotation.set(0, h.yaw, 0); d.scale.set(1, 1, 1); d.updateMatrix();
      poles.setMatrixAt(i, d.matrix); hb.setMatrixAt(i, d.matrix);
      for (let k = 0; k < 3; k++) {
        const ly = 3.4 + 0.3 - k * 0.3, fx = Math.sin(h.yaw) * 0.14, fz = Math.cos(h.yaw) * 0.14;
        d.position.set(h.x + fx, 0.16 + ly, h.z + fz); d.updateMatrix(); lamps.setMatrixAt(i * 3 + k, d.matrix);
        lamps.setColorAt(i * 3 + k, new T.Color(0x222222));
      }
      grid.addCirc(h.x, h.z, 0.12);
    });
    poles.castShadow = hb.castShadow = true;
    scene.add(poles, hb, lamps);
    const ON = [new T.Color(0x22ff66), new T.Color(0xffb020), new T.Color(0xff2a1a)], OFF = new T.Color(0x202020);
    W.updateSignals = t => {
      heads.forEach((h, i) => { const s = W.sigState(h.nd, h.g, t); for (let k = 0; k < 3; k++) lamps.setColorAt(i * 3 + k, (2 - k) === s ? ON[s] : OFF); });
      lamps.instanceColor.needsUpdate = true;
    };
  }

  // ---- parked cars along the left curb of one-way residential streets
  W.parkSlots = [];
  {
    const r = rng(99);
    for (const rd of roads) {
      if (!rd.park) continue;
      const P = rd.pts, off = -rd.w / 2 + 1.15 * (rd.o === 1 ? 1 : -1);
      for (let i = 0; i < P.length - 1; i++) {
        const [ax, az] = P[i], [bx, bz] = P[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 14) continue;
        const ux = (bx - ax) / L, uz = (bz - az) / L, rx = -uz, rz = ux;
        const fwdX = rd.o === 1 ? ux : -ux, fwdZ = rd.o === 1 ? uz : -uz;
        for (let s = 9; s < L - 9; s += 5.6) {
          if (r() > 0.62) continue;
          // right vector of travel is (-fwdZ, fwdX); left curb = -right
          const lx = fwdZ, lz = -fwdX, o = rd.w / 2 - 1.15;
          W.parkSlots.push({ x: ax + ux * s + lx * o, z: az + uz * s + lz * o, yaw: Math.atan2(fwdX, fwdZ), seed: Math.floor(r() * 1e9), car: null });
        }
      }
    }
  }

  // ---- train route (Sarmiento line): join rail pieces into the longest chains
  {
    const segs = city.rails.filter(r => r.k === 0).map(r => toW(r.p));
    const chains = [];
    const used = new Array(segs.length).fill(false);
    const close = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.5;
    for (let s = 0; s < segs.length; s++) {
      if (used[s]) continue; used[s] = true; let ch = segs[s].slice(), grew = true;
      while (grew) {
        grew = false;
        for (let k = 0; k < segs.length; k++) {
          if (used[k]) continue; const p = segs[k];
          if (close(ch[ch.length - 1], p[0])) ch = ch.concat(p.slice(1));
          else if (close(ch[ch.length - 1], p[p.length - 1])) ch = ch.concat(p.slice(0, -1).reverse());
          else if (close(ch[0], p[p.length - 1])) ch = p.slice(0, -1).concat(ch);
          else if (close(ch[0], p[0])) ch = p.slice(1).reverse().concat(ch);
          else continue;
          used[k] = true; grew = true;
        }
      }
      chains.push(ch);
    }
    const len = c => c.reduce((a, p, i) => i ? a + Math.hypot(p[0] - c[i - 1][0], p[1] - c[i - 1][1]) : 0, 0);
    chains.sort((a, b) => len(b) - len(a));
    W.trainPaths = chains.filter(c => len(c) > 1500).slice(0, 2);
    const st = city.labels.find(l => l.t === 'Caballito' && l.k === 'station');
    W.stationPos = st ? [st.x, -st.y] : null;
  }

  progress(0.92, 'Colgando 1.176 carteles de verdad');
  await yieldUI();
  try { await Promise.race([document.fonts.load('700 34px "Barlow Condensed"'), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}
  buildSigns(W, scene, city.signs || []);
  buildProps(W, scene, city.props || {});

  // ---- neighborhoods
  W.barrios = city.barrios.map(b => ({ n: b.n, pts: toW(b.p) }));
  W.barrioAt = (x, z) => { for (const b of W.barrios) if (pointInPoly(x, z, b.pts)) return b.n; return ''; };

  progress(0.95, 'Dibujando el mapa');
  await yieldUI();
  W.mapCanvas = drawMap(W, city, toW);
  return W;
}

function drawMap(W, city, toW) {
  const S = 0.6, w = Math.ceil((W.maxX - W.minX) * S), h = Math.ceil((W.maxZ - W.minZ) * S), c = canvas(w, h), g = c.getContext('2d');
  const X = x => (x - W.minX) * S, Z = z => (z - W.minZ) * S;
  g.fillStyle = '#2b3036'; g.fillRect(0, 0, w, h);
  const poly = (pts, holes) => { g.beginPath(); const ring = p => { p.forEach(([x, z], i) => i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))); g.closePath(); }; ring(pts); (holes || []).forEach(ring); };
  g.fillStyle = '#454c55'; city.blocks.forEach((b, i) => { poly(toW(b), (city.blockHoles[i] || []).map(toW)); g.fill('evenodd'); });
  const AC = ['#4c7346', '#6f6a55', '#4f8a47', '#7a4a3c', '#3a6f99'];
  city.areas.forEach(a => { g.fillStyle = AC[a.k]; poly(toW(a.p), (a.h || []).map(toW)); g.fill('evenodd'); });
  g.lineCap = 'round'; g.lineJoin = 'round';
  const order = [...W.roads].sort((a, b) => b.c - a.c);
  for (const r of order) {
    g.strokeStyle = r.c <= 1 ? '#d8c27a' : r.c <= 3 ? '#b9bec4' : r.c === 5 ? '#6c737b' : '#9aa1a8';
    g.lineWidth = Math.max(2, r.w * S * 0.9);
    g.beginPath(); r.pts.forEach(([x, z], i) => i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))); g.stroke();
  }
  city.rails.forEach(rl => { if (rl.k) return; g.strokeStyle = '#7d6f60'; g.lineWidth = 3; g.setLineDash([6, 4]); g.beginPath(); toW(rl.p).forEach(([x, z], i) => i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))); g.stroke(); g.setLineDash([]); });
  g.strokeStyle = 'rgba(255,214,102,0.8)'; g.lineWidth = 3; g.setLineDash([10, 7]);
  g.beginPath(); toW(city.caballito).forEach(([x, z], i) => i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))); g.closePath(); g.stroke(); g.setLineDash([]);
  return { c, S, X, Z };
}
