// ---------- facade atlas: 4x4 tiles of typical Caballito building fronts ----------
// tangent-space normal map from an image's brightness: dark recesses (windows, mortar) read as deeper
function normalFromCanvas(src, strength) {
  const w = src.width, h = src.height, d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h); for (let i = 0, j = 0; i < lum.length; i++, j += 4) lum[i] = (d[j] * 0.3 + d[j + 1] * 0.59 + d[j + 2] * 0.11) / 255;
  const out = canvas(w, h), og = out.getContext('2d'), id = og.createImageData(w, h), o = id.data;
  for (let y = 0; y < h; y++) {
    const y0 = y > 0 ? y - 1 : y, y1 = y < h - 1 ? y + 1 : y;
    for (let x = 0; x < w; x++) {
      const x0 = x > 0 ? x - 1 : x, x1 = x < w - 1 ? x + 1 : x;
      const dx = (lum[y * w + x1] - lum[y * w + x0]) * strength, dy = (lum[y1 * w + x] - lum[y0 * w + x]) * strength;
      const il = 1 / Math.sqrt(dx * dx + dy * dy + 1), k = (y * w + x) * 4;
      o[k] = (-dx * il * 0.5 + 0.5) * 255; o[k + 1] = (dy * il * 0.5 + 0.5) * 255; o[k + 2] = (il * 0.5 + 0.5) * 255; o[k + 3] = 255;
    }
  }
  og.putImageData(id, 0, 0); return out;
}
// [tile index, metres across one tile repeat, metres up one tile repeat]
const TILES = {
  APT: [0, 12.8, 11.6], BRICK: [1, 12.8, 11.6], CLASSIC: [2, 12.8, 11.6], GLASS: [3, 12, 14],
  HOUSE: [4, 14, 6.8], HMOD: [5, 14, 6.8], STONE: [6, 14, 6.8], SHOP: [7, 20, 4],
  PLAIN: [8, 10, 10], LOBBY: [9, 16, 3.2], MURA: [10, 1, 1], MURB: [11, 1, 1],
  ROOFR: [12, 4, 4], ROOFM: [13, 6, 6], SHOPB: [14, 20, 4], BRICKC: [15, 4, 4],
};
const tileAt = i => [i % 4, Math.floor(i / 4)];

function makeAtlas(IMG) {
  const S = 4096, H = 1024, c = canvas(S, S), e = canvas(S / 2, S / 2), mm = canvas(S / 2, S / 2), g = c.getContext('2d', { willReadFrequently: true }), ge = e.getContext('2d'), gm = mm.getContext('2d'), r = rng(77);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, S / 2, S / 2); ge.setTransform(0.5, 0, 0, 0.5, 0, 0);
  // material mask: G = roughness, B = metalness. Walls are matte by default.
  gm.fillStyle = 'rgb(255,226,0)'; gm.fillRect(0, 0, S / 2, S / 2); gm.setTransform(0.5, 0, 0, 0.5, 0, 0);
  const mat = (x, y, w, h, rough, metal) => { gm.fillStyle = `rgb(255,${Math.round(rough * 255)},${Math.round(metal * 255)})`; gm.fillRect(x, y, w, h); };
  // tile a real photo texture over a wall; pxPerM is this tile's resolution, photoM how many metres one photo covers
  const photo = (img, x, y, w, h, pxPerM, photoM, tint) => {
    if (!img) { rect(g, tint || '#eee', x, y, w, h); return; }
    const p = g.createPattern(img, 'repeat'), s = pxPerM * photoM / img.width; p.setTransform(new DOMMatrix([s, 0, 0, s, x, y]));
    g.save(); g.fillStyle = p; g.fillRect(x, y, w, h); if (tint) { g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fillRect(x, y, w, h); } g.restore();
  };
  const O = i => [(i % 4) * H, Math.floor(i / 4) * H];
  const rect = (ctx, col, x, y, w, h) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  const glass = (x, y, w, h, dark) => { const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, dark ? '#2b3640' : '#3a4a56'); gr.addColorStop(1, '#141c22'); g.fillStyle = gr; g.fillRect(x, y, w, h); mat(x, y, w, h, 0.05, 0.25); };
  const blind = (x, y, w, h, frac, col) => { rect(g, col, x, y, w, h * frac); g.fillStyle = 'rgba(0,0,0,0.13)'; for (let s = y; s < y + h * frac; s += 7) g.fillRect(x, s, w, 2); return h * frac; };
  const lit = (x, y, w, h, p) => { if (r() < p) rect(ge, r() < 0.75 ? '#ffc980' : '#d6e6ff', x, y, w, h); };
  const bricks = (x0, y0, w, h, base, mortar, bw, bh, vary) => {
    rect(g, mortar, x0, y0, w, h);
    for (let y = y0, row = 0; y < y0 + h; y += bh, row++) for (let x = x0 - (row % 2) * bw / 2; x < x0 + w; x += bw) {
      const k = 1 + (r() - 0.5) * vary; const cc = base.map(v => Math.round(clamp(v * k, 0, 255)));
      g.fillStyle = `rgb(${cc})`; g.fillRect(Math.max(x0, x + 1), y + 1, Math.min(bw - 2, x0 + w - x - 1), bh - 2);
    }
  };
  const ironRail = (x, y, w, h) => { mat(x, y, w, h, 0.45, 0.6); rect(g, '#1c1c1c', x, y, w, 5); rect(g, '#1c1c1c', x, y + h - 4, w, 4); for (let k = x + 4; k < x + w; k += 11) g.fillRect(k, y, 3, h); };

  // 0 APT: modern block with balconies and roller blinds (4 bays x 4 floors, 256 px = 3.2 m x 2.9 m)
  { const [ox, oy] = O(0); photo(IMG.stucco, ox, oy, H, H, 80, 2.4);
    for (let f = 0; f < 4; f++) for (let b = 0; b < 4; b++) {
      const x = ox + b * 256, y = oy + H - (f + 1) * 256, bal = r() < 0.5, wx = x + 44, ww = 168, wy = bal ? y + 36 : y + 62, wh = bal ? 208 : 140;
      rect(g, '#d8d2c6', x, y + 244, 256, 12); rect(g, '#c9c2b4', wx - 8, wy - 8, ww + 16, wh + 16); glass(wx, wy, ww, wh);
      rect(g, '#e9e6e0', wx + ww / 2 - 3, wy, 6, wh);
      const bh = blind(wx, wy, ww, wh, r() * (r() < 0.3 ? 0.95 : 0.55), '#b8b1a3'); lit(wx, wy + bh, ww, wh - bh, 0.38);
      if (bal) { rect(g, '#e4dfd5', x + 16, y + 232, 224, 14); g.fillStyle = 'rgba(160,190,200,0.45)'; g.fillRect(x + 20, y + 160, 216, 72); rect(g, '#8e9599', x + 20, y + 158, 216, 5); }
    }
    noise(g, ox, oy, H, H, 5, r); }
  // 1 BRICK: 1970s exposed brick ("ladrillo visto") with concrete slabs and aluminium windows
  { const [ox, oy] = O(1); photo(IMG.brick, ox, oy, H, H, 80, 2.0);
    for (let f = 0; f < 4; f++) {
      const y = oy + H - (f + 1) * 256; rect(g, '#cfcac0', ox, y + 230, H, 26); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(ox, y + 226, H, 4);
      for (let b = 0; b < 4; b++) {
        const x = ox + b * 256, wide = r() < 0.6, wx = wide ? x + 24 : x + 66, ww = wide ? 208 : 124, wy = y + 70, wh = 120;
        rect(g, '#9aa0a5', wx - 6, wy - 6, ww + 12, wh + 12); glass(wx, wy, ww, wh, true);
        for (let k = 1; k < (wide ? 3 : 2); k++) rect(g, '#9aa0a5', wx + ww * k / (wide ? 3 : 2) - 2, wy, 4, wh);
        const bh = blind(wx, wy, ww, wh, r() * 0.8, '#c4bba9'); lit(wx, wy + bh, ww, wh - bh, 0.35);
        rect(g, '#d7d1c4', wx - 10, wy + wh + 6, ww + 20, 10);
      }
    }
    noise(g, ox, oy, H, H, 10, r); }
  // 2 CLASSIC: 1930s-50s plaster front with French windows, wooden shutters and iron balconies
  { const [ox, oy] = O(2); photo(IMG.beige, ox, oy, H, H, 80, 2.4, '#f6efe2');
    for (let f = 0; f < 4; f++) {
      const y = oy + H - (f + 1) * 256; rect(g, '#d9cfbb', ox, y + 236, H, 20); rect(g, '#f6efe1', ox, y + 232, H, 4);
      for (let b = 0; b < 4; b++) {
        const x = ox + b * 256, wx = x + 78, ww = 100, wy = y + 30, wh = 196;
        rect(g, '#f7f1e4', wx - 14, wy - 22, ww + 28, wh + 22); rect(g, '#cbbfa8', wx - 18, wy - 30, ww + 36, 10);
        glass(wx, wy, ww, wh); rect(g, '#e8e1d2', wx + ww / 2 - 3, wy, 6, wh);
        const sh = pick(['#3f5a40', '#5b4632', '#33475a', '#6e6a5c'], r), open = r();
        if (open < 0.45) { rect(g, sh, wx, wy, ww, wh); g.fillStyle = 'rgba(0,0,0,0.25)'; for (let s = wy; s < wy + wh; s += 12) g.fillRect(wx, s, ww, 3); rect(g, '#222', wx + ww / 2 - 1, wy, 2, wh); }
        else { rect(g, sh, wx - 40, wy, 36, wh); rect(g, sh, wx + ww + 4, wy, 36, wh); lit(wx, wy, ww, wh, 0.4); }
        rect(g, '#d4c9b3', x + 56, y + 206, 144, 12); ironRail(x + 62, y + 160, 132, 48);
      }
    }
    noise(g, ox, oy, H, H, 14, r); }
  // 3 GLASS: curtain-wall tower (4 bays x 4 floors, 256 px = 3 m x 3.5 m)
  { const [ox, oy] = O(3); mat(ox, oy, H, H, 0.06, 0.35);
    for (let f = 0; f < 4; f++) {
      const y = oy + H - (f + 1) * 256; glass(ox, y, H, 196); rect(g, '#59666e', ox, y + 196, H, 60);
      for (let k = 0; k <= 16; k++) rect(g, '#2f383e', ox + k * 64 - 3, y, 6, 256);
      for (let b = 0; b < 16; b++) if (r() < 0.3) { g.fillStyle = 'rgba(220,235,245,0.18)'; g.fillRect(ox + b * 64 + 4, y + 8, 56, 180); }
      for (let b = 0; b < 8; b++) lit(ox + b * 128, y, 128, 196, 0.35);
    }
    noise(g, ox, oy, H, H, 8, r); }
  // 4 HOUSE: Italianate "casa chorizo" front with pilasters, cornice, tall door and iron grilles (4 bays x 2 floors, 256x512 = 3.5 m x 3.4 m)
  { const [ox, oy] = O(4); photo(IMG.stucco, ox, oy, H, H, 73, 2.4, '#fbf6ee');
    for (let f = 0; f < 2; f++) for (let b = 0; b < 4; b++) {
      const x = ox + b * 256, y = oy + H - (f + 1) * 512;
      if (f === 0) rect(g, '#bdb19e', x, y + 440, 256, 72);
      if (f === 1) { rect(g, '#e2d9c9', x, y, 256, 46); for (let k = 0; k < 256; k += 22) rect(g, '#cdc2ae', x + k, y + 46, 12, 14); rect(g, '#c9bfae', x, y + 60, 256, 8); }
      rect(g, '#e9e1d2', x, y, 18, 512); rect(g, '#e9e1d2', x + 238, y, 18, 512);
      const door = f === 0 && b === 1, wx = x + 64, ww = 128, wy = door ? y + 100 : y + 120, wh = door ? 410 : 290;
      rect(g, '#d5ccbb', wx - 12, wy - 16, ww + 24, wh + 16); rect(g, '#c5baa6', wx - 22, wy - 36, ww + 44, 16);
      if (door) { rect(g, '#4e3626', wx, wy, ww, wh); rect(g, '#3b291d', wx + ww / 2 - 2, wy, 4, wh); glass(wx + 10, wy + 10, ww - 20, 70, true); rect(g, '#c8a34a', wx + ww / 2 + 10, wy + 220, 8, 8); }
      else {
        glass(wx, wy, ww, wh, true); const sh = pick(['#3f5a40', '#5b4632', '#2f4a5a', '#6b6f5a'], r);
        rect(g, sh, wx - 46, wy, 40, wh); rect(g, sh, wx + ww + 6, wy, 40, wh);
        g.fillStyle = 'rgba(0,0,0,0.25)'; for (let s = wy; s < wy + wh; s += 12) { g.fillRect(wx - 46, s, 40, 3); g.fillRect(wx + ww + 6, s, 40, 3); }
        if (f === 0) { g.fillStyle = '#151515'; for (let k = 0; k < 6; k++) g.fillRect(wx + 8 + k * 22, wy, 4, wh); g.fillRect(wx, wy + wh * 0.5, ww, 4); }
        else ironRail(wx - 20, wy + wh - 90, ww + 40, 90);
        lit(wx, wy, ww, wh, 0.3);
      }
    }
    noise(g, ox, oy, H, H, 16, r); }
  // 5 HMOD: 1960s-90s house with a metal garage door, intercom door and barred windows
  { const [ox, oy] = O(5); photo(IMG.beige, ox, oy, H, H, 73, 2.4);
    rect(g, '#a79e90', ox, oy + H - 70, H, 70);
    { const x = ox + 20, y = oy + H - 380; rect(g, '#7d7a74', x - 8, y - 8, 456, 388); for (let s = y; s < y + 372; s += 14) { rect(g, '#9b9891', x, s, 440, 11); } }
    { const x = ox + 540, y = oy + H - 420; rect(g, '#5a5148', x, y, 140, 400); rect(g, '#2c2c2c', x + 10, y + 10, 120, 120); g.fillStyle = '#151515'; for (let k = 0; k < 6; k++) g.fillRect(x + 10 + k * 22, y + 10, 3, 120); }
    { const x = ox + 760, y = oy + H - 360; glass(x, y, 220, 170, true); g.fillStyle = '#151515'; for (let k = 0; k < 10; k++) g.fillRect(x + k * 22, y, 4, 170); g.fillRect(x, y + 80, 220, 4); lit(x, y, 220, 170, 0.35); }
    rect(g, '#d9d3c7', ox, oy + 470, H, 26);
    for (let b = 0; b < 3; b++) { const x = ox + 60 + b * 330, y = oy + 120; rect(g, '#9aa0a5', x - 6, y - 6, 252, 202); glass(x, y, 240, 190, true); const bh = blind(x, y, 240, 190, r() * 0.7, '#cfc6b4'); lit(x, y + bh, 240, 190 - bh, 0.35); }
    noise(g, ox, oy, H, H, 12, r); }
  // 6 STONE: grey "piedra París" petit-hôtel front with arched windows and rusticated base
  { const [ox, oy] = O(6); photo(IMG.concrete, ox, oy, H, H, 73, 2.5, '#d8d2c6');
    for (let y = oy + H - 512; y < oy + H; y += 64) { rect(g, '#a49d91', ox, y, H, 4); for (let x = ox + ((y / 64) % 2) * 80; x < ox + H; x += 160) rect(g, '#a49d91', x, y, 4, 64); }
    rect(g, '#cfc8bb', ox, oy + 470, H, 40); rect(g, '#cfc8bb', ox, oy, H, 40);
    for (let f = 0; f < 2; f++) for (let b = 0; b < 4; b++) {
      const x = ox + b * 256 + 70, y = oy + H - (f + 1) * 512 + 130, w = 116, h = 280;
      g.fillStyle = '#d3cdc1'; g.beginPath(); g.moveTo(x - 14, y + h); g.lineTo(x - 14, y); g.arc(x + w / 2, y, w / 2 + 14, Math.PI, 0); g.lineTo(x + w + 14, y + h); g.fill();
      const gr = g.createLinearGradient(0, y - w / 2, 0, y + h); gr.addColorStop(0, '#6f8798'); gr.addColorStop(1, '#1d2932'); g.fillStyle = gr;
      g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y); g.arc(x + w / 2, y, w / 2, Math.PI, 0); g.lineTo(x + w, y + h); g.fill();
      if (f === 1) ironRail(x - 24, y + h - 70, w + 48, 70);
      if (r() < 0.3) { ge.fillStyle = '#ffc980'; ge.fillRect(x, y - w / 2, w, h + w / 2); }
    }
    noise(g, ox, oy, H, H, 18, r); }
  // 7 SHOP and 14 SHOPB: storefronts without text (real names are separate signs), 4 shops of 5 m x 4 m
  const shopTile = (i, awning) => {
    const [ox, oy] = O(i);
    const SC = ['#b3261e', '#1f5f9e', '#2f7d4a', '#e0a21b', '#6a2c8a', '#1b1b1b', '#d9531e', '#0f7c8c', '#7a5230', '#c23b6b'];
    for (let b = 0; b < 4; b++) {
      const x = ox + b * 256, y = oy; rect(g, '#ece7de', x, y, 256, H);
      const sc = pick(SC, r); rect(g, sc, x + 6, y + 40, 244, 150); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x + 6, y + 40, 244, 10);
      rect(ge, sc, x + 6, y + 40, 244, 150);
      if (awning) { for (let k = 0; k < 8; k++) rect(g, k % 2 ? '#f2efe8' : pick(SC, r), x + 6 + k * 30.5, y + 200, 30.5, 90); rect(g, 'rgba(0,0,0,0.25)', x + 6, y + 290, 244, 10); }
      else rect(g, '#5c5c5c', x + 6, y + 200, 244, 14);
      const gy = y + (awning ? 300 : 214), gh = 990 - (gy - y);
      const gg = g.createLinearGradient(0, gy, 0, gy + gh); gg.addColorStop(0, '#8aa0ad'); gg.addColorStop(0.5, '#3d4c55'); gg.addColorStop(1, '#2a3238');
      g.fillStyle = gg; g.fillRect(x + 14, gy, 228, gh); mat(x + 14, gy, 228, gh, 0.06, 0.2);
      for (let k = 0; k < 7; k++) { g.fillStyle = `hsla(${r() * 360},50%,60%,0.35)`; g.fillRect(x + 24 + r() * 180, gy + gh * 0.4 + r() * gh * 0.5, 16 + r() * 34, 24 + r() * 70); }
      rect(g, '#9a9a9a', x + 124, gy, 8, gh);
      const shut = r() < 0.3 ? r() * 0.85 : 0.04;
      rect(g, '#a7aaad', x + 14, gy, 228, gh * shut); g.fillStyle = 'rgba(0,0,0,0.18)'; for (let s = gy; s < gy + gh * shut; s += 9) g.fillRect(x + 14, s, 228, 3);
      rect(ge, '#ffe2b0', x + 14, gy + gh * shut, 228, gh * (1 - shut));
      rect(g, '#3a3a3a', x, y + 990, 256, 34); rect(g, '#d8d0c2', x, y, 6, H); rect(g, '#d8d0c2', x + 250, y, 6, H);
    }
    noise(g, ox, oy, H, H, 10, r);
  };
  shopTile(7, false); shopTile(14, true);
  // 8 PLAIN: plaster for party walls ("medianeras") and plain roofs
  { const [ox, oy] = O(8); photo(IMG.grey, ox, oy, H, H, 102, 3, '#f2f0ec');
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(90,80,70,${0.03 + r() * 0.05})`; g.fillRect(ox + r() * H, oy + r() * H * 0.3, 6 + r() * 30, 100 + r() * 600); }
    for (let k = 0; k < 400; k++) { g.fillStyle = `rgba(0,0,0,${r() * 0.05})`; g.fillRect(ox + r() * H, oy + r() * H, 20 + r() * 80, 20 + r() * 80); }
    noise(g, ox, oy, H, H, 22, r); }
  // 9 LOBBY: apartment ground floor: marble entrance, granite cladding, garage door, intercom (4 bays of 4 m x 3.2 m)
  { const [ox, oy] = O(9); rect(g, '#d6d2ca', ox, oy, H, H);
    for (let k = 0; k < 60; k++) { g.strokeStyle = `rgba(120,115,105,${0.15 + r() * 0.2})`; g.lineWidth = 1 + r() * 2; g.beginPath(); const x = ox + r() * 256; g.moveTo(x, oy + r() * H); g.bezierCurveTo(x + 40, oy + r() * H, x - 30, oy + r() * H, x + r() * 60, oy + r() * H); g.stroke(); }
    { const x = ox + 40, y = oy + 160; rect(g, '#8e9499', x - 8, y - 8, 192, 870); glass(x, y, 176, 856); rect(g, '#8e9499', x + 86, y, 6, 856); rect(ge, '#ffe7c2', x, y, 176, 856); rect(g, '#2d2d2d', x + 60, y - 70, 60, 40); g.fillStyle = '#e8e2d0'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.fillText(String(1000 + Math.floor(r() * 4000)), x + 90, y - 40); }
    { const x = ox + 256; rect(g, '#4a4846', x, oy, 256, H); for (let y = oy; y < oy + H; y += 128) rect(g, '#3c3a38', x, y, 256, 3); glass(x + 70, oy + 300, 116, 300, true); g.fillStyle = '#111'; for (let k = 0; k < 6; k++) g.fillRect(x + 72 + k * 20, oy + 300, 3, 300); }
    { const x = ox + 512; rect(g, '#6f6c66', x, oy + 120, 256, 904); for (let s = oy + 130; s < oy + H; s += 16) rect(g, '#9b9891', x + 10, s, 236, 12); rect(g, '#d9d3c7', x, oy + 90, 256, 30); }
    { const x = ox + 768; rect(g, '#cbc5bb', x, oy, 256, H); rect(g, '#7b7f83', x + 80, oy + 380, 96, 150); for (let k = 0; k < 6; k++) rect(g, '#2b2b2b', x + 92, oy + 392 + k * 22, 72, 12); }
    rect(g, '#bdb6aa', ox, oy, H, 30); noise(g, ox, oy, H, H, 10, r); }
  // 10 and 11: murals on tall party walls
  const mural = i => {
    const [ox, oy] = O(i), P = ['#e63946', '#f4a261', '#2a9d8f', '#264653', '#e9c46a', '#8ecae6', '#ffb703', '#6a4c93', '#ff70a6', '#3a86ff', '#06d6a0'];
    const bg = g.createLinearGradient(ox, oy, ox + H, oy + H); bg.addColorStop(0, pick(P, r)); bg.addColorStop(1, pick(P, r)); g.fillStyle = bg; g.fillRect(ox, oy, H, H);
    for (let k = 0; k < 14; k++) { g.fillStyle = pick(P, r); g.globalAlpha = 0.85; g.beginPath(); const x = ox + r() * H, y = oy + r() * H, rr = 60 + r() * 260; if (r() < 0.5) g.arc(x, y, rr, 0, 7); else { g.moveTo(x, y); g.lineTo(x + rr, y + rr * (r() - 0.5)); g.lineTo(x + rr * (r() - 0.5), y + rr); } g.fill(); }
    g.globalAlpha = 1; g.strokeStyle = '#111'; g.lineWidth = 10;
    for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(ox + r() * H, oy + r() * H); g.bezierCurveTo(ox + r() * H, oy + r() * H, ox + r() * H, oy + r() * H, ox + r() * H, oy + r() * H); g.stroke(); }
    // a big stylised face, a common motif on Buenos Aires murals
    const fx = ox + 300 + r() * 420, fy = oy + 300 + r() * 400, fr = 170 + r() * 80;
    g.fillStyle = pick(P, r); g.beginPath(); g.ellipse(fx, fy, fr * 0.8, fr, 0, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#111'; g.beginPath(); g.arc(fx - fr * 0.3, fy - fr * 0.15, fr * 0.1, 0, 7); g.arc(fx + fr * 0.3, fy - fr * 0.15, fr * 0.1, 0, 7); g.fill();
    g.beginPath(); g.arc(fx, fy + fr * 0.25, fr * 0.35, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    noise(g, ox, oy, H, H, 14, r);
  };
  mural(10); mural(11);
  // 12 ROOFR: red ceramic terrace tiles; 13 ROOFM: aluminised waterproof membrane
  { const [ox, oy] = O(12); rect(g, '#7c3c2c', ox, oy, H, H); for (let y = oy; y < oy + H; y += 51.2) for (let x = ox; x < ox + H; x += 51.2) { const k = 0.85 + r() * 0.3; g.fillStyle = `rgb(${165 * k | 0},${82 * k | 0},${61 * k | 0})`; g.fillRect(x + 2, y + 2, 47, 47); } noise(g, ox, oy, H, H, 18, r); }
  { const [ox, oy] = O(13); rect(g, '#c9cbca', ox, oy, H, H); mat(ox, oy, H, H, 0.35, 0.7); for (let y = oy; y < oy + H; y += 170) { rect(g, 'rgba(0,0,0,0.12)', ox, y, H, 6); rect(g, 'rgba(255,255,255,0.25)', ox, y + 6, H, 4); } for (let k = 0; k < 30; k++) { g.fillStyle = `rgba(60,55,50,${r() * 0.12})`; g.beginPath(); g.ellipse(ox + r() * H, oy + r() * H, 30 + r() * 120, 20 + r() * 60, r() * 3, 0, 7); g.fill(); } noise(g, ox, oy, H, H, 16, r); }
  // 15 BRICKC: orange common brick, often left bare on party walls
  { const [ox, oy] = O(15); photo(IMG.brickOld, ox, oy, H, H, 256, 2.0); }

  const nc = normalFromCanvas(c, 2.2);
  const tex = new T.CanvasTexture(c), emi = new T.CanvasTexture(e), nor = new T.CanvasTexture(nc), orm = new T.CanvasTexture(mm);
  for (const t of [tex, emi, nor, orm]) { t.wrapS = t.wrapT = T.ClampToEdgeWrapping; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; }
  tex.colorSpace = emi.colorSpace = T.SRGBColorSpace; nor.colorSpace = orm.colorSpace = T.NoColorSpace;
  return { tex, emi, nor, orm };
}

// ---------- real shop signs ----------
const BRAND = [
  [/farmacity/i, '#1b3f94', '#fff'], [/carrefour/i, '#1e4fa0', '#fff'], [/^d[ií]a\b/i, '#e3051b', '#fff'], [/caf[eé] mart[ií]nez/i, '#4a1f1a', '#f3e6c8'],
  [/havanna/i, '#1b2b5a', '#f5e7c6'], [/rapipago/i, '#ffd400', '#1a1a1a'], [/santander/i, '#ec0000', '#fff'], [/bbva|franc[eé]s/i, '#004481', '#fff'],
  [/ypf/i, '#0033a0', '#fff'], [/provincia/i, '#00704a', '#fff'], [/mcdonald/i, '#da291c', '#ffc72c'], [/mostaza/i, '#d52b1e', '#ffd200'],
  [/correo argentino/i, '#ffd100', '#003a70'], [/naci[oó]n/i, '#1c5aa6', '#fff'], [/macro/i, '#003a70', '#fff'], [/movistar/i, '#019df4', '#fff'],
  [/^coto/i, '#e30613', '#fff'], [/starbucks/i, '#00704a', '#fff'], [/burger king/i, '#d62300', '#f5ebdc'], [/galicia/i, '#ff7a00', '#fff'],
  [/icbc/i, '#c4161c', '#fff'], [/shell/i, '#fbce07', '#dd1d21'], [/subway/i, '#008c15', '#ffc600'], [/bonafide/i, '#7a1e1e', '#f5e6c4'],
];
const CATCOL = {
  'amenity:pharmacy': ['#0b8a43', '#fff'], 'amenity:restaurant': ['#5b1f1f', '#f6e7cf'], 'amenity:cafe': ['#3b2618', '#f3e2c4'], 'shop:bakery': ['#c9822b', '#2a1608'],
  'shop:butcher': ['#8c1c1c', '#fff'], 'shop:greengrocer': ['#2f7d32', '#fff'], 'shop:kiosk': ['#1f5fa8', '#fff'], 'amenity:ice_cream': ['#f2b6cc', '#4a1530'],
  'amenity:bank': ['#123a6b', '#fff'], 'amenity:school': ['#f4f4f0', '#123a6b'], 'amenity:kindergarten': ['#f4f4f0', '#2b6cb0'], 'amenity:college': ['#f4f4f0', '#123a6b'],
  'shop:hairdresser': ['#1e1e1e', '#e2c27a'], 'shop:clothes': ['#151515', '#fff'], 'shop:hardware': ['#e0a21b', '#1a1a1a'], 'shop:supermarket': ['#c62828', '#fff'],
  'amenity:fast_food': ['#e65100', '#fff'], 'amenity:bar': ['#2b1a12', '#ffcf7a'], 'shop:lottery': ['#2e7d32', '#fff'], 'amenity:veterinary': ['#00897b', '#fff'],
  'shop:books': ['#3e2723', '#f4e4c1'], 'shop:pasta': ['#f3e3b5', '#7a2a1a'], 'amenity:place_of_worship': ['#efe8da', '#4a3b2a'],
};
function signColors(s, r) {
  for (const [re, bg, fg] of BRAND) if (re.test(s.b || '') || re.test(s.t)) return [bg, fg];
  if (CATCOL[s.k]) return CATCOL[s.k];
  return pick([['#1f2a44', '#fff'], ['#7b1e2b', '#fff'], ['#f2efe6', '#1b1b1b'], ['#0f5c5a', '#fff'], ['#2b2b2b', '#ffd666'], ['#a33a1f', '#fff']], r);
}
function buildSigns(W, scene, signs) {
  const SW = 256, SH = 44, COLS = 8, ROWS = Math.floor(2048 / SH), PER = COLS * ROWS, r = rng(404);
  const groups = [];
  for (let i = 0; i < signs.length; i += PER) groups.push(signs.slice(i, i + PER));
  W.signMats = [];
  groups.forEach(list => {
    const c = canvas(SW * COLS, 2048), g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
    const G = new Geo();
    list.forEach((s, i) => {
      const col = i % COLS, row = Math.floor(i / COLS), x = col * SW, y = row * SH, [bg, fg] = signColors(s, r);
      g.fillStyle = bg; g.fillRect(x, y, SW, SH); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x, y, SW, 3); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, y + SH - 3, SW, 3);
      const label = s.k === 'amenity:pharmacy' && !/farmacity/i.test(s.t) ? '✚ ' + s.t : s.t;
      g.font = `700 34px "Barlow Condensed", "Arial Narrow", sans-serif`; g.fillStyle = fg;
      const m = g.measureText(label).width, sx = Math.min(1, (SW - 16) / m);
      g.save(); g.translate(x + SW / 2, y + SH / 2 + 1); g.scale(sx, 1); g.fillText(label, 0, 0); g.restore();
      // geometry: a thin box with the label on the street-facing side
      const w = s.w, h = 0.78, yaw = Math.PI - s.a, cx = s.x, cz = -s.y, cy = 3.35, fx = Math.sin(yaw), fz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const u0 = x / c.width, u1 = (x + SW) / c.width, v1 = 1 - y / c.height, v0 = 1 - (y + SH) / c.height;
      const P = (a, b, d) => [cx + rx * a + fx * d, cy + b, cz + rz * a + fz * d];
      const q = [P(-w / 2, -h / 2, 0.06), P(w / 2, -h / 2, 0.06), P(w / 2, h / 2, 0.06), P(-w / 2, h / 2, 0.06)];
      const white = [255, 255, 255];
      const ids = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map((uv, k) => G.vert(q[k][0], q[k][1], q[k][2], fx, 0, fz, uv[0], uv[1], white));
      G.quad(ids[0], ids[1], ids[2], ids[3]);
      const ub = (x + 2) / c.width, vb = 1 - (y + SH / 2) / c.height;
      const edge = [[P(w / 2, -h / 2, 0), P(w / 2, -h / 2, 0.06), P(w / 2, h / 2, 0.06), P(w / 2, h / 2, 0)], [P(-w / 2, -h / 2, 0.06), P(-w / 2, -h / 2, 0), P(-w / 2, h / 2, 0), P(-w / 2, h / 2, 0.06)],
        [P(w / 2, h / 2, 0.06), P(-w / 2, h / 2, 0.06), P(-w / 2, h / 2, 0), P(w / 2, h / 2, 0)], [P(-w / 2, -h / 2, 0.06), P(w / 2, -h / 2, 0.06), P(w / 2, -h / 2, 0), P(-w / 2, -h / 2, 0)]];
      for (const e of edge) { const id = e.map(p => G.vert(p[0], p[1], p[2], fx, 0, fz, ub, vb, white)); G.quad(id[0], id[1], id[2], id[3]); }
    });
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
    const mat = new T.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, side: T.DoubleSide, roughness: 0.45, metalness: 0.1 });
    W.signMats.push(mat);
    const m = new T.Mesh(G.build(), mat); m.castShadow = false; m.receiveShadow = true; scene.add(m);
  });
}

// ---------- street furniture and landmarks ----------
function buildProps(W, scene, props) {
  const d = new T.Object3D(), r = rng(808);
  const inst = (geo, mat, list, place, opts = {}) => {
    if (!list.length) return null;
    const m = new T.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => { place(it, d); d.updateMatrix(); m.setMatrixAt(i, d.matrix); });
    m.castShadow = opts.shadow !== false; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); return m;
  };
  const mergeGeo = build => { const G = new Geo(); build(G); return G.build(); };
  const VC = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 });
  const yawOf = a => Math.PI - a;
  // put a prop on the sidewalk next to the curb, facing the street
  const curb = (it, off) => {
    const [x, y] = it, z = -y, nr = W.nearestRoad(x, z, 40);
    if (!nr) return [x, z, yawOf(it[it.length - 1])];
    const [ax, az, bx, bz] = nr.seg, L = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / L, uz = (bz - az) / L, px = ax + (bx - ax) * nr.t, pz = az + (bz - az) * nr.t;
    const side = Math.sign((x - px) * -uz + (z - pz) * ux) || 1, o = nr.road.w / 2 + off;
    return [px - uz * o * side, pz + ux * o * side, Math.atan2(uz * side, -ux * side)];
  };
  // bus stops: pole with the blue-and-white "PARADA" plate
  {
    const c = canvas(128, 160), g = c.getContext('2d'); g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 128, 160); g.fillStyle = '#1d4e9e'; g.fillRect(0, 0, 128, 52);
    g.fillStyle = '#fff'; g.font = '700 34px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.fillText('PARADA', 64, 38);
    g.fillStyle = '#1d4e9e'; g.fillRect(24, 70, 80, 50); g.fillStyle = '#f4f4f0'; g.fillRect(30, 76, 68, 20); g.beginPath(); g.arc(40, 126, 9, 0, 7); g.arc(88, 126, 9, 0, 7); g.fill();
    g.fillStyle = '#1d4e9e'; g.font = '600 18px "Barlow Condensed", sans-serif'; g.fillText('COLECTIVOS', 64, 150);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    const pole = new T.CylinderGeometry(0.04, 0.04, 2.9, 6); pole.translate(0, 1.45, 0);
    const plate = new T.PlaneGeometry(0.5, 0.62); plate.translate(0, 2.55, 0.05);
    const spots = props.stop.map(it => curb(it, 0.45));
    inst(pole, new T.MeshStandardMaterial({ color: 0x8a8d90 }), spots, ([x, z, a], o) => { o.position.set(x, 0.16, z); o.rotation.set(0, a, 0); });
    inst(plate, new T.MeshStandardMaterial({ map: t, side: T.DoubleSide }), spots, ([x, z, a], o) => { o.position.set(x, 0.16, z); o.rotation.set(0, a + Math.PI / 2, 0); }, { shadow: false });
    spots.forEach(([x, z]) => W.grid.addCirc(x, z, 0.08));
  }
  // benches
  inst(mergeGeo(G => { const wood = lin('#7a5a3a'), iron = lin('#2c2c2c'); for (let k = 0; k < 4; k++) G.box(0, 0.45, -0.18 + k * 0.12, 1.7, 0.04, 0.09, wood); for (let k = 0; k < 2; k++) G.box(0, 0.62 + k * 0.14, 0.26, 1.7, 0.1, 0.03, wood); G.box(0.75, 0.25, 0, 0.06, 0.5, 0.5, iron); G.box(-0.75, 0.25, 0, 0.06, 0.5, 0.5, iron); }), VC,
    props.bench.map(it => [it[0], -it[1], yawOf(it[2])]), ([x, z, a], o) => { o.position.set(x, W.ground(x, z) + 0.02, z); o.rotation.set(0, a, 0); });
  // green recycling bells ("campanas verdes")
  inst(mergeGeo(G => { const cyl = new T.CylinderGeometry(0.75, 0.85, 1.3, 12); G.geom(cyl, new T.Matrix4().makeTranslation(0, 0.65, 0), lin('#2e7d3a')); const top = new T.ConeGeometry(0.75, 0.5, 12); G.geom(top, new T.Matrix4().makeTranslation(0, 1.55, 0), lin('#2e7d3a')); G.box(0, 1.1, 0.78, 0.5, 0.12, 0.06, lin('#1b1b1b')); }), VC,
    props.recycle.map(it => curb(it, -1.2)), ([x, z, a], o) => { o.position.set(x, 0, z); o.rotation.set(0, a, 0); });
  props.recycle.forEach(it => { const [x, z] = curb(it, -1.2); W.grid.addCirc(x, z, 0.8); });
  // street bins along the curbs of parking lanes: black for household waste, green for recyclables
  {
    const bins = W.parkSlots.filter((s, i) => i % 23 === 7).map(s => { s.used = true; return s; });
    const binGeo = col => mergeGeo(G => { G.box(0, 0.7, 0, 1.0, 1.15, 1.7, lin(col)); G.box(0, 1.33, 0, 1.06, 0.1, 1.76, lin(col)); G.box(0, 0.15, 0.6, 0.9, 0.3, 0.1, lin('#222')); });
    const blk = bins.filter((s, i) => i % 3), grn = bins.filter((s, i) => !(i % 3));
    for (const [list, col] of [[blk, '#2f3234'], [grn, '#2e7d3a']]) inst(binGeo(col), VC, list, (s, o) => { o.position.set(s.x, 0, s.z); o.rotation.set(0, s.yaw, 0); });
    bins.forEach(s => { W.grid.addCirc(s.x + Math.sin(s.yaw) * 0.5, s.z + Math.cos(s.yaw) * 0.5, 0.6); W.grid.addCirc(s.x - Math.sin(s.yaw) * 0.5, s.z - Math.cos(s.yaw) * 0.5, 0.6); });
  }
  // Ecobici docks with the yellow city bikes
  inst(mergeGeo(G => { G.box(0, 0.5, 0, 0.12, 1.0, 6.4, lin('#3a3d40')); for (let k = 0; k < 6; k++) { const z = -2.7 + k * 1.08; if (k === 4) continue; G.box(0.55, 0.62, z, 1.6, 0.06, 0.06, lin('#f2c200')); G.box(0.95, 0.35, z, 0.08, 0.7, 0.06, lin('#f2c200')); const wh = new T.TorusGeometry(0.3, 0.04, 6, 12); wh.rotateY(Math.PI / 2); G.geom(wh, new T.Matrix4().makeTranslation(0.05, 0.32, z), lin('#1a1a1a')); G.geom(wh, new T.Matrix4().makeTranslation(1.2, 0.32, z), lin('#1a1a1a')); G.box(1.25, 0.95, z, 0.4, 0.06, 0.06, lin('#2a2a2a')); } }), VC,
    props.ecobici.map(it => curb(it, 1.0)), ([x, z, a], o) => { o.position.set(x, 0.16, z); o.rotation.set(0, a + Math.PI / 2, 0); });
  // tree pits ("cazuelas") under street trees
  {
    const pits = W.city.trees.filter((t, i) => i % 1 === 0).map(([x, y]) => [x, -y]).filter(([x, z]) => W.ground(x, z) > 0);
    const geo = new T.PlaneGeometry(1.1, 1.1); geo.rotateX(-Math.PI / 2);
    const m = inst(geo, new T.MeshStandardMaterial({ color: 0x4a3a2c, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), pits, ([x, z], o) => { o.position.set(x, 0.165, z); o.rotation.set(0, 0, 0); }, { shadow: false });
    if (m) m.castShadow = false;
  }
  // Subte entrances: stair openings with railings and the line's coloured sign
  {
    const LC = { A: '#18b8e8', B: '#e3001b', E: '#6d2c91' };
    const geo = mergeGeo(G => { const c = lin('#9a9690'); G.box(0.95, 0.5, 0, 0.15, 1.0, 4.2, c); G.box(-0.95, 0.5, 0, 0.15, 1.0, 4.2, c); G.box(0, 0.5, -2.05, 2.05, 1.0, 0.15, c); G.box(0, 0.17, 0, 1.75, 0.02, 4.0, lin('#151515')); for (const x of [0.95, -0.95]) G.box(x, 1.05, 0, 0.05, 0.05, 4.2, lin('#3a3a3a')); });
    const ents = props.subte.map(it => { const [x, z, a] = curb(it, 1.6); return [x, z, a, it[2], it[3]]; });
    inst(geo, VC, ents, ([x, z, a], o) => { o.position.set(x, 0, z); o.rotation.set(0, a + Math.PI / 2, 0); });
    ents.forEach(([x, z, a]) => { const fx = Math.sin(a + Math.PI / 2), fz = Math.cos(a + Math.PI / 2); for (let k = -1.6; k <= 1.6; k += 0.8) W.grid.addCirc(x + fx * k, z + fz * k, 0.9); });
    const c = canvas(512, 64 * Math.max(1, ents.length)), g = c.getContext('2d'), G = new Geo();
    ents.forEach(([x, z, a, name, line], i) => {
      const y = i * 64; g.fillStyle = '#141414'; g.fillRect(0, y, 512, 64); g.fillStyle = LC[line] || LC.A; g.beginPath(); g.arc(34, y + 32, 24, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = '700 32px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(line, 34, y + 33);
      g.textAlign = 'left'; g.fillText('SUBTE  ' + (name || '').toUpperCase(), 70, y + 33);
      const yaw = a + Math.PI / 2, fx = Math.sin(yaw), fz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw), cx = x - fx * 2.3, cz = z - fz * 2.3;
      const pole = new T.CylinderGeometry(0.05, 0.05, 2.6, 6); G.geom(pole, new T.Matrix4().makeTranslation(cx, 1.3, cz), lin('#2a2a2a'));
      const v1 = 1 - y / c.height, v0 = 1 - (y + 64) / c.height;
      for (const side of [1, -1]) {
        const P = (u, h) => [cx + rx * u * side + fx * 0.04 * side, h, cz + rz * u * side + fz * 0.04 * side];
        const q = [P(-0.8, 2.3), P(0.8, 2.3), P(0.8, 2.6), P(-0.8, 2.6)];
        const ids = [[0, v0], [1, v0], [1, v1], [0, v1]].map((uv, k) => G.vert(q[k][0], q[k][1], q[k][2], fx * side, 0, fz * side, uv[0], uv[1], [255, 255, 255]));
        if (side > 0) G.quad(ids[0], ids[3], ids[2], ids[1]); else G.quad(ids[0], ids[1], ids[2], ids[3]);
      }
    });
    if (ents.length) { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const mat = new T.MeshStandardMaterial({ map: t, vertexColors: true, side: T.DoubleSide, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0 }); W.signMats.push(mat); scene.add(new T.Mesh(G.build(), mat)); }
  }
  // statues, El Caballito weathervane and El Cid
  {
    const bronze = lin('#5d5236'), stone = lin('#b9b2a5'), G = new Geo();
    const horse = (G, m, col) => {
      const B = (x, y, z, sx, sy, sz, rx = 0) => { const g = new T.BoxGeometry(sx, sy, sz); if (rx) g.rotateX(rx); G.geom(g, new T.Matrix4().multiplyMatrices(m, new T.Matrix4().makeTranslation(x, y, z)), col); };
      B(0, 1.25, 0, 0.55, 0.6, 1.5); B(0, 1.75, 0.75, 0.3, 0.7, 0.32, -0.6); B(0, 2.05, 1.05, 0.26, 0.26, 0.6, 0.3);
      for (const [x, z] of [[0.18, 0.55], [-0.18, 0.55], [0.18, -0.55], [-0.18, -0.55]]) B(x, 0.5, z, 0.14, 1.0, 0.14);
      B(0, 1.1, -0.85, 0.1, 0.6, 0.1, 0.5);
    };
    const person = (G, m, col) => { const B = (x, y, z, sx, sy, sz) => G.geom(new T.BoxGeometry(sx, sy, sz), new T.Matrix4().multiplyMatrices(m, new T.Matrix4().makeTranslation(x, y, z)), col); B(0, 1.15, 0, 0.46, 0.6, 0.28); B(0, 1.6, 0, 0.26, 0.28, 0.26); B(0.12, 0.45, 0, 0.17, 0.9, 0.2); B(-0.12, 0.45, 0, 0.17, 0.9, 0.2); B(0.3, 1.15, 0, 0.13, 0.6, 0.14); B(-0.3, 1.15, 0.1, 0.13, 0.6, 0.14); };
    for (const [x, y, name, kind] of props.statue) {
      const z = -y, base = W.ground(x, z), yaw = r() * 6.28;
      const M = (tx, ty, tz, s = 1) => new T.Matrix4().makeTranslation(x, base, z).multiply(new T.Matrix4().makeRotationY(yaw)).multiply(new T.Matrix4().makeTranslation(tx, ty, tz)).multiply(new T.Matrix4().makeScale(s, s, s));
      if (kind === 'caballito') {
        // the little horse weathervane that gave the barrio its name, on its tall pole
        G.geom(new T.CylinderGeometry(0.08, 0.12, 7, 8), M(0, 3.5, 0), lin('#2b2b2b'));
        G.box(x, base + 6.6, z, 1.6, 0.04, 0.04, lin('#2b2b2b')); G.box(x, base + 6.6, z, 0.04, 0.04, 1.6, lin('#2b2b2b'));
        horse(G, M(0, 6.9, 0, 0.55), lin('#3a3a3a'));
        G.geom(new T.CylinderGeometry(0.9, 1.1, 0.5, 12), M(0, 0.25, 0), stone);
        W.grid.addCirc(x, z, 1.0);
      } else if (kind === 'cid') {
        G.box(x, base + 2, z, 3.4, 4, 5.2, stone); G.box(x, base + 4.1, z, 3.8, 0.25, 5.6, stone);
        horse(G, M(0, 4.2, 0, 2.2), bronze);
        const rider = statueHuman('male_32', 'Driving'); rider.root.position.set(x, base + 4.2 + 1.55, z); rider.root.rotation.y = yaw; rider.root.scale.setScalar(1.9); scene.add(rider.root);
        W.grid.addCirc(x, z, 3.0);
      } else {
        const ped = kind === 'bust' ? 1.6 : 1.4; G.box(x, base + ped / 2, z, 1.1, ped, 1.1, stone);
        if (kind === 'bust') G.geom(new T.BoxGeometry(0.5, 0.65, 0.35), M(0, ped + 0.32, 0), bronze);
        else { const s = statueHuman(pick(['male_32', 'female_31', 'male_10', 'female_9'], r), pick(['Idle_FoldArms', 'Idle_A', 'Yes'], r)); s.root.position.set(x, base + ped, z); s.root.rotation.y = yaw; s.root.scale.setScalar(1.15); scene.add(s.root); }
        W.grid.addCirc(x, z, 0.7);
      }
    }
    const m = new T.Mesh(G.build(), new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.45 })); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  }
  // newsstands ("puestos de diarios") on avenue corners
  {
    const spots = [];
    for (const nd of W.nodes) {
      if (nd.deg < 4 || !nd.und.length) continue; const av = W.roads.find(rd => rd.c <= 2 && rd.nodes && rd.nodes.includes(nd)); if (!av || r() > 0.22) continue;
      const i = av.nodes.indexOf(nd), j = i > 0 ? i - 1 : i + 1, [ax, az] = av.pts[i], [bx, bz] = av.pts[j], L = Math.hypot(bx - ax, bz - az); if (L < 20) continue;
      const ux = (bx - ax) / L, uz = (bz - az) / L, side = r() < 0.5 ? 1 : -1, o = av.w / 2 + 1.4, x = ax + ux * 14 - uz * o * side, z = az + uz * 14 + ux * o * side;
      if (W.ground(x, z) > 0) spots.push([x, z, Math.atan2(ux, uz)]);
    }
    const geo = mergeGeo(G => { const gr = lin('#2f4a3a'); G.box(0, 1.2, 0, 1.4, 2.2, 2.6, gr); G.box(0, 2.4, 0, 1.9, 0.12, 3.0, gr); for (let k = 0; k < 6; k++) G.box(0.72, 0.8 + (k % 3) * 0.42, -0.9 + Math.floor(k / 3) * 1.0, 0.03, 0.36, 0.8, lin(pick(['#d7263d', '#f4d35e', '#1b998b', '#e2e2e2', '#2e86ab', '#ff9f1c'], r))); });
    inst(geo, VC, spots, ([x, z, a], o) => { o.position.set(x, 0.16, z); o.rotation.set(0, a, 0); });
    spots.forEach(([x, z]) => W.grid.addCirc(x, z, 1.4));
  }
  // overhead cables strung across the streets, a Buenos Aires constant
  {
    const pts = [];
    for (const rd of W.roads) {
      if (rd.c < 3 || rd.c > 4) continue;
      for (let i = 0; i < rd.pts.length - 1; i++) {
        const [ax, az] = rd.pts[i], [bx, bz] = rd.pts[i + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
        for (let s = 10 + r() * 20; s < L - 8; s += 25 + r() * 30) {
          const cx = ax + ux * s, cz = az + uz * s, o = rd.w / 2 + 1.2, h0 = 6.2 + r() * 1.5, h1 = 6.2 + r() * 1.5, sag = 0.5 + r() * 0.6, skew = (r() - 0.5) * 6;
          const p0 = [cx - uz * o, h0, cz + ux * o], p1 = [cx + uz * o + ux * skew, h1, cz - ux * o + uz * skew];
          let prev = p0; for (let k = 1; k <= 6; k++) { const t = k / 6, p = [lerp(p0[0], p1[0], t), lerp(h0, h1, t) - sag * 4 * t * (1 - t), lerp(p0[2], p1[2], t)]; pts.push(...prev, ...p); prev = p; }
        }
      }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
    scene.add(new T.LineSegments(g, new T.LineBasicMaterial({ color: 0x1a1a1a })));
  }
}
