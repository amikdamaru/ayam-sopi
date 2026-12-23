// Processes the raw spritesheets in /raw into individual game assets in /public/assets.
// Usage: node scripts/process-assets.mjs
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const RAW = 'raw';
const OUT = 'public/assets';
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const mk = (p) => fs.mkdirSync(p, { recursive: true });

async function loadRGBA(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, W: info.width, H: info.height };
}

function crop(img, x0, y0, w, h) {
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    img.data.copy(out, y * w * 4, ((y0 + y) * img.W + x0) * 4, ((y0 + y) * img.W + x0 + w) * 4);
  }
  return { data: out, W: w, H: h };
}

/**
 * Removes the background that is connected to the image border.
 * isBg(r,g,b) decides which pixels belong to the background.
 * Edge pixels of the remaining figure get soft alpha (un-blended from white).
 */
function matte(img, isBg) {
  const { data, W, H } = img;
  const bg = new Uint8Array(W * H);
  const stack = [];
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const k = y * W + x;
    if (bg[k]) return;
    const i = k * 4;
    if (data[i + 3] < 10 || isBg(data[i], data[i + 1], data[i + 2])) {
      bg[k] = 1;
      stack.push(k);
    }
  };
  for (let x = 0; x < W; x++) { push(x, 0); push(x, H - 1); }
  for (let y = 0; y < H; y++) { push(0, y); push(W - 1, y); }
  while (stack.length) {
    const k = stack.pop();
    const x = k % W, y = (k / W) | 0;
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }
  for (let k = 0; k < W * H; k++) {
    const i = k * 4;
    if (bg[k]) { data[i + 3] = 0; continue; }
    // anti-alias: pixels touching the background are blended with white in the source
    const x = k % W, y = (k / W) | 0;
    const touches = (x > 0 && bg[k - 1]) || (x < W - 1 && bg[k + 1]) || (y > 0 && bg[k - W]) || (y < H - 1 && bg[k + W]);
    if (touches) {
      const m = Math.min(data[i], data[i + 1], data[i + 2]);
      const a = Math.max(0.35, Math.min(1, (255 - m) / 120));
      for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, Math.round((data[i + c] - 255 * (1 - a)) / a)));
      data[i + 3] = Math.round(a * 255);
    }
  }
  return img;
}

const nearWhite = (r, g, b) => Math.min(r, g, b) > 222 && Math.max(r, g, b) - Math.min(r, g, b) < 28;

function bbox(img, alphaMin = 16) {
  let x0 = img.W, y0 = img.H, x1 = -1, y1 = -1;
  for (let y = 0; y < img.H; y++) for (let x = 0; x < img.W; x++) {
    if (img.data[(y * img.W + x) * 4 + 3] > alphaMin) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function blank(W, H) { return { data: Buffer.alloc(W * H * 4), W, H }; }

function paste(dst, src, ox, oy) {
  for (let y = 0; y < src.H; y++) for (let x = 0; x < src.W; x++) {
    const dx = x + ox, dy = y + oy;
    if (dx < 0 || dy < 0 || dx >= dst.W || dy >= dst.H) continue;
    const s = (y * src.W + x) * 4, d = (dy * dst.W + dx) * 4;
    for (let c = 0; c < 4; c++) dst.data[d + c] = src.data[s + c];
  }
}

async function savePNG(img, file, resize) {
  mk(path.dirname(file));
  let s = sharp(img.data, { raw: { width: img.W, height: img.H, channels: 4 } });
  if (resize) s = s.resize(resize.w, resize.h, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: 'lanczos3' });
  await s.png({ compressionLevel: 9, palette: false }).toFile(file);
}

/* ------------------------------------------------------------------ tiles */

function findTileColumns(src, y0, y1) {
  // the rounded corners of neighbouring tiles leave a white "dip" on the top edge
  const top = [];
  for (let x = 0; x < src.W; x++) {
    let y = y0;
    while (y <= y1) {
      const i = (y * src.W + x) * 4;
      if (!nearWhite(src.data[i], src.data[i + 1], src.data[i + 2])) break;
      y++;
    }
    top.push(y - y0);
  }
  const bounds = [];
  let x = 0;
  while (x < src.W) {
    if (top[x] > 12) { const s = x; while (x < src.W && top[x] > 12) x++; bounds.push(Math.round((s + x - 1) / 2)); } else x++;
  }
  return bounds;
}

function findRowBands(src) {
  const bands = [];
  let s = -1;
  for (let y = 0; y < src.H; y++) {
    let any = false;
    for (let x = 0; x < src.W; x++) {
      const i = (y * src.W + x) * 4;
      if (!nearWhite(src.data[i], src.data[i + 1], src.data[i + 2])) { any = true; break; }
    }
    if (any && s < 0) s = y;
    if (!any && s >= 0) { if (y - s > 40) bands.push([s, y - 1]); s = -1; }
  }
  return bands;
}

/** Horizontal 3-slice stretch: keeps caps and the letter, widens the flat tile body. */
function stretchTile(t, targetW) {
  // letter ink incl. anti-aliased edges; only searched inside the tile body (outline excluded)
  const isLetter = (i) => t.data[i + 3] > 200 && t.data[i] < 225 && t.data[i + 1] < 185 && t.data[i + 2] < 150 && t.data[i] - t.data[i + 2] > 20;
  let lx0 = t.W, lx1 = -1;
  for (let y = Math.round(t.H * 0.18); y < Math.round(t.H * 0.8); y++) for (let x = 16; x < t.W - 16; x++) {
    if (isLetter((y * t.W + x) * 4)) { if (x < lx0) lx0 = x; if (x > lx1) lx1 = x; }
  }
  if (process.env.DEBUG_TILES) console.log('letter', lx0, lx1, 'w', t.W);
  const cap = 12;
  const gL0 = cap, gL1 = Math.max(cap + 2, lx0 - 4); // left body gap
  const gR0 = Math.min(t.W - cap - 2, lx1 + 4), gR1 = t.W - cap; // right body gap
  const extra = targetW - t.W;
  if (extra <= 0) return t;
  const eL = Math.round(extra / 2), eR = extra - eL;
  // piecewise map of output x -> source x
  const segs = [
    [0, gL0, 0, gL0],
    [gL0, gL1 + eL, gL0, gL1],
    [gL1 + eL, gR0 + eL, gL1, gR0],
    [gR0 + eL, gR1 + extra, gR0, gR1],
    [gR1 + extra, targetW, gR1, t.W],
  ];
  const out = blank(targetW, t.H);
  for (let ox = 0; ox < targetW; ox++) {
    const sg = segs.find((s) => ox >= s[0] && ox < s[1]) || segs[segs.length - 1];
    const sx = sg[2] + ((ox - sg[0] + 0.5) * (sg[3] - sg[2])) / Math.max(1, sg[1] - sg[0]) - 0.5;
    const xa = Math.max(0, Math.min(t.W - 1, Math.floor(sx))), xb = Math.min(t.W - 1, xa + 1), f = Math.max(0, Math.min(1, sx - xa));
    for (let y = 0; y < t.H; y++) {
      const a = (y * t.W + xa) * 4, b = (y * t.W + xb) * 4, d = (y * targetW + ox) * 4;
      for (let c = 0; c < 4; c++) out.data[d + c] = Math.round(t.data[a + c] * (1 - f) + t.data[b + c] * f);
    }
  }
  return out;
}

async function processTiles() {
  const src = await loadRGBA(`${RAW}/2.png`);
  const bands = findRowBands(src);
  if (bands.length !== 4) throw new Error(`expected 4 tile rows, got ${bands.length}`);
  const tiles = [];
  bands.forEach(([y0, y1], r) => {
    const b = findTileColumns(src, y0, y1);
    if (b.length !== 14) throw new Error(`row ${r}: expected 14 column bounds, got ${b.length}`);
    for (let c = 0; c < 13; c++) {
      const x0 = Math.max(0, b[c] - 1), x1 = b[c + 1] + 1;
      const t = matte(crop(src, x0, Math.max(0, y0 - 3), x1 - x0, y1 - y0 + 7), nearWhite);
      const bb = bbox(t, 40);
      const tight = crop(t, bb.x0, bb.y0, bb.w, bb.h);
      tiles.push({ kind: r < 2 ? 'primary' : 'secondary', letter: LETTERS[(r % 2) * 13 + c], img: tight });
    }
  });
  const S = 150; // uniform canvas (square)
  const report = [];
  for (const t of tiles) {
    const st = stretchTile(t.img, 136);
    const canvas = blank(S, S);
    paste(canvas, st, Math.round((S - st.W) / 2), Math.round((S - st.H) / 2));
    await savePNG(canvas, `${OUT}/tiles/${t.kind}/${t.letter}.png`, { w: 128, h: 128 });
    report.push(`${t.kind}/${t.letter} src ${t.img.W}x${t.img.H} -> ${st.W}x${st.H}`);
  }
  console.log(report.join('\n'));
}

/* ------------------------------------------------------------ characters */

function columnRuns(img, alphaMin = 20) {
  const runs = [];
  let s = -1;
  for (let x = 0; x < img.W; x++) {
    let any = false;
    for (let y = 0; y < img.H; y++) if (img.data[(y * img.W + x) * 4 + 3] > alphaMin) { any = true; break; }
    if (any && s < 0) s = x;
    if (!any && s >= 0) { if (x - s > 50) runs.push([s, x - 1]); s = -1; }
  }
  if (s >= 0) runs.push([s, img.W - 1]);
  return runs;
}

/** x-centre of the body, measured on the widest dark-outline row in the lower half (excludes FX marks). */
function anchorX(img, isFeet) {
  let sum = 0, n = 0;
  for (let y = Math.floor(img.H * 0.75); y < img.H; y++) for (let x = 0; x < img.W; x++) {
    const i = (y * img.W + x) * 4;
    if (img.data[i + 3] > 128 && isFeet(img.data[i], img.data[i + 1], img.data[i + 2])) { sum += x; n++; }
  }
  return n ? sum / n : img.W / 2;
}

async function processCharacters({ file, names, outDir, removeShadow, size, isFeet }) {
  const src = await loadRGBA(file);
  // make white backgrounds transparent first
  const shadow = (r, g, b) => r > 185 && r < 245 && g > 160 && g < 230 && b > 150 && b < 225 && r - b > 8 && r - b < 55 && r - g < 42;
  matte(src, removeShadow ? (r, g, b) => nearWhite(r, g, b) || shadow(r, g, b) : nearWhite);
  const runs = columnRuns(src);
  if (runs.length !== names.length) throw new Error(`${file}: expected ${names.length} figures, got ${runs.length}`);
  const figs = runs.map(([a, b]) => {
    const part = crop(src, a, 0, b - a + 1, src.H);
    const bb = bbox(part, 20);
    const img = crop(part, bb.x0, bb.y0, bb.w, bb.h);
    return { img, ax: anchorX(img, isFeet) };
  });
  // shared canvas: align bottoms and body centres so swapping expressions does not jump
  const left = Math.max(...figs.map((f) => f.ax));
  const right = Math.max(...figs.map((f) => f.img.W - f.ax));
  const half = Math.ceil(Math.max(left, right)) + 8;
  const H = Math.max(...figs.map((f) => f.img.H)) + 8;
  const W = half * 2;
  for (let i = 0; i < figs.length; i++) {
    const f = figs[i];
    const canvas = blank(W, H);
    paste(canvas, f.img, Math.round(half - f.ax), H - 4 - f.img.H);
    const scale = size / Math.max(W, H);
    await savePNG(canvas, `${outDir}/${names[i]}.png`, { w: Math.round(W * scale), h: Math.round(H * scale) });
    console.log(`${outDir}/${names[i]}.png  fig ${f.img.W}x${f.img.H}  canvas ${W}x${H} -> ${Math.round(W * scale)}x${Math.round(H * scale)}`);
  }
}

async function processStageClear() {
  mk(`${OUT}/ui`);
  await sharp(`${RAW}/3.png`).resize(900).png({ compressionLevel: 9, palette: true, quality: 92, effort: 10 }).toFile(`${OUT}/ui/stage-clear.png`);
  console.log('ui/stage-clear.png', fs.statSync(`${OUT}/ui/stage-clear.png`).size, 'bytes');
}

async function processIcons() {
  // app icon: happy mother chicken on the warm background
  mk('public/icons');
  const mother = `${OUT}/chicken/mother/success.png`;
  for (const [size, pad, name] of [[192, 0.1, 'icon-192.png'], [512, 0.1, 'icon-512.png'], [512, 0.2, 'maskable-512.png'], [180, 0.1, 'apple-touch-icon.png']]) {
    const inner = Math.round(size * (1 - pad * 2));
    const fg = await sharp(mother).resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer();
    await sharp({ create: { width: size, height: size, channels: 4, background: '#FFE3B8' } })
      .composite([{ input: fg, gravity: 'center' }])
      .png()
      .toFile(`public/icons/${name}`);
  }
  const fav = await sharp(mother).resize(64, 64, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  fs.writeFileSync('public/icons/favicon-64.png', fav);
  console.log('icons written');
}

const isBrown = (r, g, b) => r < 140 && g < 90 && b < 80; // dark outline

await processTiles();
await processCharacters({ file: `${RAW}/5.png`, names: ['idle', 'success', 'angry'], outDir: `${OUT}/chicken/mother`, removeShadow: false, size: 520, isFeet: isBrown });
await processCharacters({ file: `${RAW}/4.png`, names: ['flapping', 'idle'], outDir: `${OUT}/chicken/baby`, removeShadow: true, size: 256, isFeet: isBrown });
await processStageClear();
await processIcons();
