// End-to-end test in a real Chromium browser (system Chrome via playwright-core).
// Usage: npm run build && npx vite preview --port 4173  (in another shell)
//        node tests/e2e.mjs [outDir]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { buildDictionary } from '../src/services/dictionary.js';
import { TIMER_MS } from '../src/config.js';

const URL_ = process.env.E2E_URL || 'http://127.0.0.1:4173/';
const OUT = process.argv[2] || 'e2e-out';
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
fs.mkdirSync(OUT, { recursive: true });

const dict = buildDictionary(fs.readFileSync('public/dict/kbbi.txt', 'utf8'));
const results = [];
const check = (name, cond, extra = '') => { results.push({ name, ok: !!cond, extra }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function readBoard(page) {
  return page.$$eval('.grid .cell', (cells) => cells.map((c) => {
    const b = c.querySelector('.tile');
    const src = b?.querySelector('img')?.getAttribute('src') || '';
    const m = /tiles\/(primary|secondary)\/([A-Z])\.png/.exec(src);
    return m ? { kind: m[1], letter: m[2], picked: b.classList.contains('picked') } : null;
  }));
}

/** best word: formable, unused, maximises primary tiles used */
function solve(board, used, { maxLen = 6, avoid = new Set() } = {}) {
  const prim = {}, all = {};
  board.forEach((t) => { if (!t) return; all[t.letter] = (all[t.letter] ?? 0) + 1; if (t.kind === 'primary') prim[t.letter] = (prim[t.letter] ?? 0) + 1; });
  let best = null;
  for (const w of dict.index.words) {
    if (w.length > maxLen || used.has(w) || avoid.has(w)) continue;
    const need = {};
    for (const l of w) need[l] = (need[l] ?? 0) + 1;
    let ok = true, score = 0;
    for (const [l, c] of Object.entries(need)) {
      if ((all[l] ?? 0) < c) { ok = false; break; }
      score += Math.min(c, prim[l] ?? 0);
    }
    if (ok && score > 0 && (!best || score > best.score || (score === best.score && w.length < best.word.length))) best = { word: w, score };
  }
  if (!best) return null;
  const taken = new Set();
  const idx = [];
  for (const l of best.word) {
    let i = board.findIndex((t, k) => t && !taken.has(k) && t.letter === l && t.kind === 'primary');
    if (i < 0) i = board.findIndex((t, k) => t && !taken.has(k) && t.letter === l);
    taken.add(i);
    idx.push(i);
  }
  return { ...best, idx };
}

async function tapCell(page, i) {
  const box = await page.locator('.grid .cell').nth(i).boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}
/** the countdown keeps running during slow scripted checks; restart the round if it ran out */
async function ensurePlaying(page) {
  if (await page.locator('.modal-over').count()) {
    await page.locator('.modal-over .btn-primary').tap();
    await page.waitForSelector('.modal-over', { state: 'detached' });
    return true;
  }
  return false;
}
/** background -> foreground restarts the countdown at a full bar (spec'd behaviour) */
async function freshTimer(page) {
  await ensurePlaying(page);
  await restartTimer(page);
}
async function restartTimer(page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}
/** fraction of the timer bar that is filled */
const timerFill = (page) => page.evaluate(() => document.querySelector('.timer-fill').getBoundingClientRect().width / document.querySelector('.timer-track').getBoundingClientRect().width);
/** the level is on screen but the countdown has not started */
async function expectWaiting(page, label, ms = 2000) {
  await sleep(ms);
  const fill = await timerFill(page);
  check(`${label}: timer waits for the first tap (full, not running)`, fill > 0.99 && (await page.locator('.timer.waiting').count()) === 1 && (await page.locator('.modal-over').count()) === 0, `fill=${fill.toFixed(3)} after ${ms}ms`);
}
const text = (page, sel) => page.locator(sel).first().innerText();
const chicks = async (page) => Number((await text(page, '.cp-count')).split('/')[0]);
const book = async (page) => Number(await text(page, '.pill-btn span'));
const crown = async (page) => Number(await page.locator('.stats-row .pill').first().innerText());

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const mobile = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' };
const ctx = await browser.newContext(mobile);
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const external = [];
page.on('request', (r) => { const u = r.url(); if (!u.startsWith(new URL(URL_).origin) && !u.startsWith('blob:') && !u.startsWith('data:')) external.push(u); });

// ---------------------------------------------------------------- loading
await page.goto(URL_);
await page.waitForSelector('.btn-big', { timeout: 20000 });
check('loading screen ends with MAIN button after dictionary load', await page.locator('.load-info').innerText().then((t) => t.includes('47')));
await page.screenshot({ path: `${OUT}/01-loading.png` });
await page.locator('.btn-big').tap();
await page.waitForSelector('.grid .cell .tile');
let board = await readBoard(page);
check('grid has 36 cells, all primary at round start', board.length === 36 && board.every((t) => t.kind === 'primary'));
check('round 1, crown 0, book 0', (await text(page, '.pill-round')) === 'RONDE 1' && (await crown(page)) === 0 && (await book(page)) === 0);
await expectWaiting(page, 'MAIN');
check('hint tells the player the clock starts on first tap', (await page.locator('.sel-empty').innerText()).includes('huruf pertama'));
await page.screenshot({ path: `${OUT}/02-start.png` });

// ------------------------------------------------------ layout / no scroll
const lay = await page.evaluate(() => ({
  sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight,
  grid: document.querySelector('.grid').getBoundingClientRect().toJSON(),
  tile: document.querySelector('.grid .cell').getBoundingClientRect().width,
}));
check('no horizontal scroll', lay.sw <= lay.iw, JSON.stringify({ sw: lay.sw, iw: lay.iw }));
check('everything fits vertically', lay.grid.bottom <= lay.ih && lay.sh <= lay.ih, `gridBottom=${Math.round(lay.grid.bottom)} ih=${lay.ih}`);
check('tiles large enough to tap (>= 44px)', lay.tile >= 44, `${lay.tile.toFixed(1)}px`);

// ------------------------------------------------- selection / deselection
await tapCell(page, 35); await tapCell(page, 0); await tapCell(page, 17);
let sel = await page.$$eval('.sel-tile img', (a) => a.map((i) => i.alt));
check('free selection follows tap order (no adjacency)', sel.join('') === board[35].letter + board[0].letter + board[17].letter, sel.join(''));
await tapCell(page, 0);
sel = await page.$$eval('.sel-tile img', (a) => a.map((i) => i.alt));
// tapping the ghost of a picked tile in the grid returns it (tap at 0 above already did)
check('tap on picked tile in grid returns it, order kept', sel.join('') === board[35].letter + board[17].letter, sel.join(''));
board = await readBoard(page);
check('picked tile shows as faint ghost, returned tile is full again', !board[0].picked && board[35].picked &&
  (await page.locator('.grid .cell').nth(35).evaluate((c) => c.classList.contains('vacant') && Number(getComputedStyle(c.querySelector('img')).opacity) < 0.3)));
await page.locator('.sel-tile').nth(1).tap();
sel = await page.$$eval('.sel-tile img', (a) => a.map((i) => i.alt));
check('tap in selected section returns tile', sel.join('') === board[35].letter, sel.join(''));
await page.locator('.sel-tile').nth(0).tap();

// ---------------------------------------------------------- empty submit
await page.locator('.submit-btn').tap();
await sleep(100);
check('empty submit ignored (no toast)', (await page.locator('.toast').count()) === 0);

// ---------------------------------------------------------- invalid word
board = await readBoard(page);
let bad = null;
for (let a = 0; a < 36 && !bad; a++) for (let b = 0; b < 36 && !bad; b++) for (let c = 0; c < 36 && !bad; c++) {
  if (a === b || b === c || a === c) continue;
  const w = board[a].letter + board[b].letter + board[c].letter;
  if (!dict.has(w)) bad = [a, b, c];
}
for (const i of bad) await tapCell(page, i);
await page.locator('.submit-btn').tap();
await sleep(80);
check('invalid word: angry mother', await page.locator('.mother img.on').getAttribute('src').then((s) => s.includes('angry')));
check('invalid word: toast shown', (await page.locator('.toast.bad').innerText()).includes('kamus'));
check('invalid word: tiles returned, none destroyed', (await page.locator('.sel-tile').count()) === 0 && JSON.stringify((await readBoard(page)).map((t) => t.letter)) === JSON.stringify(board.map((t) => t.letter)));
await page.screenshot({ path: `${OUT}/03-invalid.png` });

// short word
await tapCell(page, 1); await tapCell(page, 2);
await page.locator('.submit-btn').tap();
await sleep(60);
check('short word: light feedback', (await page.locator('.toast.bad').innerText()).includes('3 huruf'));

// ----------------------------------------------------------- valid word
await freshTimer(page);
board = await readBoard(page);
const used = new Set();
let sol = solve(board, used);
const before = { chicks: await chicks(page), book: await book(page) };
for (const i of sol.idx) await tapCell(page, i);
await page.screenshot({ path: `${OUT}/04-selected.png` });
await page.locator('.submit-btn').tap();
used.add(sol.word);
await sleep(200);
await page.screenshot({ path: `${OUT}/05-breaking.png` });
check('valid word: success mother', await page.locator('.mother img.on').getAttribute('src').then((s) => s.includes('success')));
const flying = await page.locator('.fx-chick').count();
check('valid word: one flying chick per primary', flying === sol.score, `word=${sol.word} primaries=${sol.score} flying=${flying}`);
await sleep(600);
await page.screenshot({ path: `${OUT}/06-flying.png` });
await sleep(900);
await restartTimer(page);
const after = { chicks: await chicks(page), book: await book(page) };
check('chick counter increases by #primary after arrival', after.chicks - before.chicks === sol.score, `${before.chicks}->${after.chicks}`);
check('book +1 for new word', after.book === before.book + 1);
board = await readBoard(page);
check('used positions now hold secondary tiles', sol.idx.every((i) => board[i].kind === 'secondary'));
check('other positions untouched', board.filter((t) => t.kind === 'primary').length === 36 - sol.score);
// regression: a freshly spawned (risen) tile must also turn into a faint ghost when picked
await tapCell(page, sol.idx[0]);
await sleep(250);
const spawnedGhost = await page.locator('.grid .cell').nth(sol.idx[0]).evaluate((c) => {
  const cs = getComputedStyle(c.querySelector('img'));
  return { picked: c.querySelector('.tile').classList.contains('picked'), opacity: Number(cs.opacity) };
});
check('freshly spawned tile becomes a faint ghost when picked', spawnedGhost.picked && spawnedGhost.opacity < 0.3, JSON.stringify(spawnedGhost));
await page.locator('.sel-tile').nth(0).tap();
await sleep(300);
check('returned spawned tile is fully visible again', Number(await page.locator('.grid .cell').nth(sol.idx[0]).evaluate((c) => getComputedStyle(c.querySelector('img')).opacity)) > 0.95);

// repeated word in same round
const rep = solve(board, new Set(), { avoid: new Set() });
// plant: find the used word again only if formable
{
  const need = {}; for (const l of sol.word) need[l] = (need[l] ?? 0) + 1;
  const prim = board.map((t, i) => ({ t, i }));
  const idx = []; const taken = new Set();
  let ok = true;
  for (const l of sol.word) {
    const f = prim.find((x) => !taken.has(x.i) && x.t.letter === l && x.t.kind === 'primary') || prim.find((x) => !taken.has(x.i) && x.t.letter === l);
    if (!f) { ok = false; break; }
    taken.add(f.i); idx.push(f.i);
  }
  if (ok && idx.some((i) => board[i].kind === 'primary')) {
    for (const i of idx) await tapCell(page, i);
    await page.locator('.submit-btn').tap();
    await sleep(60);
    check('repeated word rejected', (await page.locator('.toast.bad').innerText()).includes('sudah dipakai'));
  } else {
    console.log('SKIP  repeated-word check (word not formable again on this board)', rep?.word);
  }
}

// ----------------------------------------------- play the round to clear
let guard = 0;
let repeatChecked = false;
while (guard++ < 40) {
  if (await page.locator('.modal-clear').count()) break;
  if (!(await page.locator('.modal-over').count()) && (await page.locator('.timer.low').count())) await restartTimer(page);
  board = await readBoard(page);
  const prim = board.filter((t) => t.kind === 'primary').length;
  if (prim === 0) { await sleep(400); continue; }
  if (!repeatChecked) {
    // try to re-submit an already used word of this round
    const gameUsed = await page.evaluate(() => window.__ayam?.store.getState().usedWords ?? []);
    for (const uw of gameUsed) {
      const idx = []; const taken = new Set();
      for (const l of uw) {
        let i = board.findIndex((t, k) => !taken.has(k) && t.letter === l && t.kind === 'primary');
        if (i < 0) i = board.findIndex((t, k) => !taken.has(k) && t.letter === l);
        if (i < 0) { idx.length = 0; break; }
        taken.add(i); idx.push(i);
      }
      if (idx.length === uw.length && idx.some((i) => board[i].kind === 'primary')) {
        const bc = await book(page);
        for (const i of idx) await tapCell(page, i);
        await page.locator('.submit-btn').tap();
        await sleep(60);
        const tt = await page.locator('.toast').first().innerText().catch(() => '(no toast)');
        check('repeated word in same round rejected', tt.includes('sudah dipakai'), `${uw}: ${tt}`);
        check('repeated word: board unchanged, book unchanged', JSON.stringify((await readBoard(page)).map((t) => t.letter + t.kind)) === JSON.stringify(board.map((t) => t.letter + t.kind)) && (await book(page)) === bc);
        repeatChecked = true;
        await restartTimer(page);
        break;
      }
    }
  }
  sol = solve(board, used, { maxLen: guard <= 4 ? 3 : 6 });
  if (!sol) { console.log('no solution?!', board.map((t) => t.letter + t.kind[0]).join(' ')); break; }
  for (const i of sol.idx) await tapCell(page, i);
  await page.locator('.submit-btn').tap();
  used.add(sol.word);
  await sleep(120);
  if (await page.locator('.modal-over').count()) { console.log('game over during auto-play'); break; }
}
if (!repeatChecked) console.log('SKIP  repeated word (no used word formable again in this run; covered by unit tests)');
await page.waitForSelector('.modal-clear', { timeout: 8000 }).catch(() => {});
await sleep(400);
await page.screenshot({ path: `${OUT}/07-stage-clear.png` });
check('stage clear modal after 36 chicks', (await page.locator('.modal-clear').count()) === 1);
check('36/36 chicks shown', (await text(page, '.cp-count')) === '36/36');
check('crown = 1 after clear', (await crown(page)) === 1);
const bookAfterRound = await book(page);

// reload while on stage clear -> no double crown
await page.reload();
await page.waitForSelector('.btn-big');
await page.locator('.btn-big').tap();
await page.waitForSelector('.modal-clear');
check('refresh on stage clear: crown still 1', (await crown(page)) === 1);
await page.locator('.modal-clear .btn-primary').tap();
await sleep(200);
board = await readBoard(page);
check('LANJUTKAN: round 2 with 36 primary', (await text(page, '.pill-round')) === 'RONDE 2' && board.every((t) => t.kind === 'primary'));
check('book kept across rounds', (await book(page)) === bookAfterRound);

// --------------------------------------------------- game over by timer
await expectWaiting(page, 'LANJUTKAN');
await tapCell(page, 0);
await sleep(150);
check('first tap starts the countdown', (await page.locator('.timer.waiting').count()) === 0 && (await timerFill(page)) < 0.995);
await sleep(TIMER_MS + 300);
check('game over modal when timer runs out', (await page.locator('.modal-over').count()) === 1);
await page.screenshot({ path: `${OUT}/08-game-over.png` });
check('game over: crown unchanged', (await crown(page)) === 1);
await page.reload();
await page.waitForSelector('.btn-big');
await page.locator('.btn-big').tap();
await page.waitForSelector('.modal-over');
check('game over restored after refresh', true);
await page.locator('.modal-over .btn-primary').tap();
await sleep(150);
check('ULANGI RONDE: same round, 36 primary', (await text(page, '.pill-round')) === 'RONDE 2' && (await readBoard(page)).every((t) => t.kind === 'primary'));
await expectWaiting(page, 'ULANGI RONDE', 1500);

// --------------------------------------------- restore mid-round on reload
await freshTimer(page);
board = await readBoard(page);
sol = solve(board, new Set(await page.evaluate(() => window.__ayam?.store.getState().usedWords ?? [])));
for (const i of sol.idx) await tapCell(page, i);
await page.locator('.submit-btn').tap();
await sleep(1600);
const snap = { board: await readBoard(page), chicks: await chicks(page) };
await page.reload();
await page.waitForSelector('.btn-big');
check('resume button offers to continue the round', (await page.locator('.btn-big').innerText()).includes('LANJUT RONDE 2'));
await page.locator('.btn-big').tap();
await page.waitForSelector('.grid .cell .tile');
const rb = await readBoard(page);
check('refresh restores grid letters/kinds', JSON.stringify(rb.map((t) => t.letter + t.kind)) === JSON.stringify(snap.board.map((t) => t.letter + t.kind)));
check('refresh restores chick progress', (await chicks(page)) === snap.chicks);

// --------------------------------------------- background pauses timer
await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  document.dispatchEvent(new Event('visibilitychange'));
});
await sleep(TIMER_MS + 500);
check('timer paused in background (no game over)', (await page.locator('.modal-over').count()) === 0);
await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  document.dispatchEvent(new Event('visibilitychange'));
});
const w = await page.evaluate(() => document.querySelector('.timer-fill').getBoundingClientRect().width / document.querySelector('.timer-track').getBoundingClientRect().width);
await sleep(50);
check('timer restarts full after returning', w > 0.9, w.toFixed(2));

// ------------------------------------------------------------ settings
await page.locator('.settings-btn').tap();
await page.waitForSelector('.modal-settings');
await page.screenshot({ path: `${OUT}/09-settings.png` });
await page.locator('.toggle').first().tap();
await page.locator('.modal-settings .btn-primary').tap();
await page.reload();
await page.waitForSelector('.btn-big');
await page.locator('.btn-big').tap();
await page.locator('.settings-btn').tap();
check('audio preference persisted (BGM off)', (await page.locator('.toggle').first().getAttribute('aria-checked')) === 'false');
await page.locator('.btn-soft').first().tap();
await page.waitForSelector('.modal-book');
check('book modal lists words', (await page.locator('.word-chip').count()) === (await book(page)));
await page.screenshot({ path: `${OUT}/10-book.png` });
await page.locator('.modal-book .btn-primary').tap();

// ------------------------------------------------------- PWA / offline
const swOk = await page.evaluate(async () => {
  const reg = await navigator.serviceWorker.ready;
  return !!reg.active;
});
check('service worker registered and active', swOk);
const manifest = await page.evaluate(async () => (await fetch('./manifest.webmanifest')).json());
check('manifest readable (standalone, icons 192/512)', manifest.display === 'standalone' && manifest.icons.some((i) => i.sizes === '192x192') && manifest.icons.some((i) => i.sizes === '512x512'));
await sleep(1500);
const cached = await page.evaluate(async () => {
  const keys = await caches.keys();
  const c = await caches.open(keys.find((k) => k.startsWith('ayam-sopi-')));
  const reqs = await c.keys();
  const u = reqs.map((r) => new URL(r.url).pathname);
  return { n: u.length, dict: u.some((p) => p.endsWith('/dict/kbbi.txt')), bgm: u.some((p) => p.endsWith('/audio/audio.mp3')), tiles: u.filter((p) => p.includes('/tiles/')).length };
});
check('cache holds dictionary, BGM and 52 tiles', cached.dict && cached.bgm && cached.tiles === 52, JSON.stringify(cached));

await ctx.setOffline(true);
await page.reload();
await page.waitForSelector('.btn-big', { timeout: 15000 }).catch(() => {});
check('app loads offline (dictionary from cache)', (await page.locator('.btn-big').count()) === 1);
await page.locator('.btn-big').tap();
await freshTimer(page);
board = await readBoard(page);
sol = solve(board, new Set(await page.evaluate(() => window.__ayam?.store.getState().usedWords ?? [])));
for (const i of sol.idx) await tapCell(page, i);
await page.locator('.submit-btn').tap();
await sleep(100);
check('offline: valid word accepted', (await page.locator('.toast.good').count()) === 1);
const bgmOk = await page.evaluate(async () => (await fetch('./audio/audio.mp3')).ok);
check('offline: BGM available', bgmOk);
await ctx.setOffline(false);

// ---------------------------------------------------------- reset
await page.locator('.settings-btn').tap();
await page.locator('.btn-danger-soft').tap();
await page.screenshot({ path: `${OUT}/11-reset-confirm.png` });
await page.locator('.btn-danger').tap();
await sleep(300);
check('reset: crown 0, book 0, round 1', (await crown(page)) === 0 && (await book(page)) === 0 && (await text(page, '.pill-round')) === 'RONDE 1');

check('no external requests', external.length === 0, external.slice(0, 3).join(' '));
check('no console/page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await ctx.close();

// ------------------------------------------------- other screen sizes
for (const [w, h, name] of [[360, 640, 'small-360x640'], [412, 915, 'large-412x915'], [1280, 800, 'desktop-1280x800']]) {
  const c = await browser.newContext({ ...mobile, viewport: { width: w, height: h }, isMobile: w < 800, hasTouch: true });
  const p = await c.newPage();
  await p.goto(URL_);
  await p.waitForSelector('.btn-big');
  await p.locator('.btn-big').tap();
  await p.waitForSelector('.grid .cell .tile');
  await sleep(300);
  const l = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, ih: innerHeight, gb: document.querySelector('.grid').getBoundingClientRect().bottom, tile: document.querySelector('.grid .cell').getBoundingClientRect().width, yard: document.querySelector('.yard').getBoundingClientRect().height }));
  check(`${name}: fits, no h-scroll`, l.sw <= l.iw && l.gb <= l.ih, JSON.stringify(l));
  await p.screenshot({ path: `${OUT}/layout-${name}.png` });
  await c.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
process.exit(failed.length ? 1 : 0);
