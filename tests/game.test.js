import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import { buildDictionary } from '../src/services/dictionary.js';
import { createLetterGenerator } from '../src/game/letters.js';
import { findPlayableWord, createRoundTiles, replaceWithSecondary, makePlayable } from '../src/game/board.js';
import { validateSubmission, normalizeWord } from '../src/game/words.js';
import { createTimer } from '../src/game/timer.js';
import { TIMER_MS as T } from '../src/config.js';
import { createIdbStorage, createMemoryStorage } from '../src/services/storage.js';
import { createGameStore } from '../src/game/store.js';

let dict, gen;
beforeAll(() => {
  dict = buildDictionary(fs.readFileSync('public/dict/kbbi.txt', 'utf8'));
  gen = createLetterGenerator(dict.frequencies);
});

/** manual clock for the timer */
function fakeClock() {
  let t = 0;
  const jobs = [];
  return {
    now: () => t,
    schedule: (fn, ms) => { const j = { fn, at: t + ms, live: true }; jobs.push(j); return j; },
    cancel: (j) => { if (j) j.live = false; },
    advance(ms) {
      const end = t + ms;
      for (;;) {
        const due = jobs.filter((j) => j.live && j.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        t = Math.max(t, due.at);
        due.live = false;
        due.fn();
      }
      t = end;
    },
  };
}

async function makeStore({ storage, clock = fakeClock(), kick = true } = {}) {
  storage = storage ?? createMemoryStorage();
  const timer = createTimer({ now: clock.now, schedule: clock.schedule, cancel: clock.cancel });
  const store = createGameStore({ dictionary: dict, storage, timer, generator: gen });
  await store.init();
  store.start();
  // like a player: the first tap starts the countdown (tile taken back right away)
  if (kick && store.getState().status === 'playing') { const id = store.getState().tiles[0].id; store.select(id); store.deselect(id); }
  return { store, timer, clock, storage };
}

/** forces the board letters so that `word` can be typed from primary tiles at given indices */
function plant(store, letters, startIndex = 0, kind = 'primary') {
  const s = store.getState();
  const tiles = s.tiles.map((t, i) => (i >= startIndex && i < startIndex + letters.length ? { ...t, letter: letters[i - startIndex], kind } : t));
  store.__setTilesForTest(tiles);
  return tiles.slice(startIndex, startIndex + letters.length).map((t) => t.id);
}

function typeIds(store, ids) { ids.forEach((id) => store.select(id)); }

describe('A. dictionary', () => {
  it('loads the KBBI list into a Set', () => {
    expect(dict.size).toBeGreaterThan(40000);
    expect(dict.set instanceof Set).toBe(true);
  });
  it('MEJA is found, JAME is rejected', () => {
    expect(dict.has('MEJA')).toBe(true);
    expect(dict.has('JAME')).toBe(false);
  });
  it('case-insensitive via normalisation', () => {
    expect(dict.has(normalizeWord(' meja '))).toBe(true);
    expect(dict.has(normalizeWord('MeJa'))).toBe(true);
  });
  it('contains only A–Z words, no duplicates', () => {
    for (const w of dict.set) expect(/^[A-Z]+$/.test(w)).toBe(true);
    const lines = fs.readFileSync('public/dict/kbbi.txt', 'utf8').trim().split('\n');
    expect(new Set(lines).size).toBe(lines.length);
  });
  it('empty dictionary refuses to load', () => {
    expect(() => buildDictionary('\n  \n')).toThrow();
  });
  it('letter frequencies sum to 1 and A is most common', () => {
    const sum = dict.frequencies.reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 6);
    const maxI = dict.frequencies.indexOf(Math.max(...dict.frequencies));
    expect(String.fromCharCode(65 + maxI)).toBe('A');
  });
});

describe('C. validation rules', () => {
  const base = () => ({ dictionary: dict.set, usedWords: new Set() });
  it('valid word', () => expect(validateSubmission({ ...base(), word: 'meja', primaryCount: 4 }).ok).toBe(true));
  it('unknown word', () => expect(validateSubmission({ ...base(), word: 'JAME', primaryCount: 4 }).reason).toBe('unknown'));
  it('short word', () => expect(validateSubmission({ ...base(), word: 'DI', primaryCount: 2 }).reason).toBe('short'));
  it('all-secondary word', () => expect(validateSubmission({ ...base(), word: 'BUKU', primaryCount: 0 }).reason).toBe('no-primary'));
  it('mixed word', () => expect(validateSubmission({ ...base(), word: 'KURSI', primaryCount: 2 }).ok).toBe(true));
  it('repeated word', () => expect(validateSubmission({ dictionary: dict.set, usedWords: new Set(['MEJA']), word: 'meja', primaryCount: 1 }).reason).toBe('used'));
  it('empty', () => expect(validateSubmission({ ...base(), word: '', primaryCount: 0 }).reason).toBe('empty'));
});

describe('B. grid generation', () => {
  it('round starts with 36 primary tiles, unique ids, playable', () => {
    for (let k = 0; k < 50; k++) {
      const { tiles } = createRoundTiles({ generator: gen, index: dict.index });
      expect(tiles).toHaveLength(36);
      expect(tiles.every((t) => t.kind === 'primary' && /^[A-Z]$/.test(t.letter))).toBe(true);
      expect(new Set(tiles.map((t) => t.id)).size).toBe(36);
      expect(findPlayableWord(tiles, dict.index)).toBeTruthy();
    }
  });
  it('letter distribution follows dataset frequency (A far more common than Q)', () => {
    const counts = {};
    for (let i = 0; i < 20000; i++) { const l = gen.pickRaw(); counts[l] = (counts[l] ?? 0) + 1; }
    expect(counts.A).toBeGreaterThan(2000);
    expect(counts.Q ?? 0).toBeLessThan(200);
  });
  it('replacement only touches destroyed positions and makes secondaries', () => {
    const { tiles } = createRoundTiles({ generator: gen, index: dict.index });
    const idx = [3, 10, 20];
    const r = replaceWithSecondary(tiles, idx, { generator: gen, index: dict.index, nextSeq: 100 });
    r.tiles.forEach((t, i) => {
      if (idx.includes(i)) { expect(t.kind).toBe('secondary'); expect(t.id).not.toBe(tiles[i].id); }
      else expect(t).toEqual(tiles[i]);
    });
  });
  it('an unplayable board is repaired by changing few letters, keeping one primary usable', () => {
    // one primary Q, everything else consonant soup
    const tiles = Array.from({ length: 36 }, (_, i) => ({ id: `x${i}`, letter: i === 0 ? 'Q' : 'X', kind: i === 0 ? 'primary' : 'secondary' }));
    expect(findPlayableWord(tiles, dict.index)).toBeNull();
    const fixed = makePlayable(tiles, { generator: gen, index: dict.index, fresh: [] });
    const w = findPlayableWord(fixed.tiles, dict.index);
    expect(w).toBeTruthy();
    expect(w).toContain('Q');
    expect(fixed.changed.length).toBeLessThanOrEqual(5);
    expect(fixed.tiles[0]).toEqual(tiles[0]);
    fixed.tiles.forEach((t, i) => { expect(t.id).toBe(tiles[i].id); expect(t.kind).toBe(tiles[i].kind); });
  });
});

describe('timer', () => {
  it('counts down from the full duration and expires once', () => {
    const c = fakeClock();
    let fired = 0;
    const t = createTimer({ now: c.now, schedule: c.schedule, cancel: c.cancel, onExpire: () => fired++ });
    t.restart();
    c.advance(1000);
    expect(t.getRemaining()).toBe(T - 1000);
    c.advance(T - 1000);
    expect(fired).toBe(1);
    c.advance(5000);
    expect(fired).toBe(1);
  });
  it('no drift: remaining derives from the clock even when callbacks are late', () => {
    const c = fakeClock();
    const t = createTimer({ now: c.now, schedule: c.schedule, cancel: c.cancel });
    t.restart();
    // simulate a blocked main thread: time moves without callbacks running
    const lateNow = c.now() + 2500;
    const t2 = createTimer({ now: () => lateNow, schedule: c.schedule, cancel: c.cancel });
    t.restart(); expect(t.getRemaining()).toBe(T);
    expect(t2.getRemaining()).toBe(T);
  });
  it('pause freezes, restart gives a full bar', () => {
    const c = fakeClock();
    let fired = 0;
    const t = createTimer({ now: c.now, schedule: c.schedule, cancel: c.cancel, onExpire: () => fired++ });
    t.restart(); c.advance(2500); t.pause();
    c.advance(60000);
    expect(fired).toBe(0);
    t.restart();
    expect(t.getRemaining()).toBe(T);
  });
});

describe('store gameplay', () => {
  let ctx;
  beforeEach(async () => { ctx = await makeStore(); });

  it('free selection in tap order, no double select, deselect keeps order', () => {
    const { store } = ctx;
    const ids = store.getState().tiles.map((t) => t.id);
    expect(store.select(ids[35])).toBe(true);
    expect(store.select(ids[0])).toBe(true);
    expect(store.select(ids[17])).toBe(true);
    expect(store.select(ids[0])).toBe(false);
    expect(store.getState().selected).toEqual([ids[35], ids[0], ids[17]]);
    store.deselect(ids[0]);
    expect(store.getState().selected).toEqual([ids[35], ids[17]]);
    // grid positions never moved
    expect(store.getState().tiles.map((t) => t.id)).toEqual(ids);
  });

  it('empty submit is ignored', () => {
    const r = ctx.store.submit();
    expect(r.reason).toBe('empty');
    expect(ctx.store.getState().status).toBe('playing');
  });

  it('valid word: tiles break, chicks per primary, secondaries replace, timer resets, book grows', () => {
    const { store, timer, clock } = ctx;
    const ids = plant(store, 'MEJA', 0);
    const otherIds = store.getState().tiles.slice(4).map((t) => t.id);
    const events = [];
    store.onEvent((e) => events.push(e));
    clock.advance(2000);
    typeIds(store, ids);
    const r = store.submit();
    expect(r.ok).toBe(true);
    const s = store.getState();
    expect(timer.getRemaining()).toBe(T);
    expect(s.primaryDestroyed).toBe(4);
    expect(s.tiles.slice(0, 4).every((t) => t.kind === 'secondary')).toBe(true);
    expect(s.tiles.slice(0, 4).every((t) => !ids.includes(t.id))).toBe(true);
    expect(s.tiles.slice(4).map((t) => t.id)).toEqual(otherIds);
    expect(s.bookCount).toBe(1);
    expect(s.usedWords).toEqual(['MEJA']);
    const ev = events.find((e) => e.type === 'accepted');
    expect(ev.chicks).toHaveLength(4);
    expect(s.chicksCollected).toBe(0); // counted only when they arrive
    ev.chicks.forEach((c) => store.chickArrived(c.id));
    ev.chicks.forEach((c) => store.chickArrived(c.id)); // duplicates ignored
    expect(store.getState().chicksCollected).toBe(4);
  });

  it('mixed word: 2 primary + 3 secondary = 2 chicks', () => {
    const { store } = ctx;
    const p = plant(store, 'KU', 0, 'primary');
    const sIds = plant(store, 'RSI', 10, 'secondary');
    typeIds(store, [...p, ...sIds]);
    const events = [];
    store.onEvent((e) => events.push(e));
    expect(store.submit().ok).toBe(true);
    expect(events[0].chicks).toHaveLength(2);
    expect(store.getState().primaryDestroyed).toBe(2);
  });

  it('secondary-only word is rejected and does not reset timer', () => {
    const { store, timer, clock } = ctx;
    const ids = plant(store, 'BUKU', 0, 'secondary');
    clock.advance(1000);
    typeIds(store, ids);
    const r = store.submit();
    expect(r.reason).toBe('no-primary');
    expect(timer.getRemaining()).toBe(T - 1000);
    expect(store.getState().selected).toEqual([]);
    expect(store.getState().tiles.slice(0, 4).map((t) => t.id)).toEqual(ids);
  });

  it('invalid and repeated words are rejected without resetting the timer', () => {
    const { store, timer, clock } = ctx;
    let ids = plant(store, 'JAME', 0);
    clock.advance(500);
    typeIds(store, ids);
    expect(store.submit().reason).toBe('unknown');
    expect(timer.getRemaining()).toBe(T - 500);
    ids = plant(store, 'MEJA', 0);
    typeIds(store, ids);
    expect(store.submit().ok).toBe(true);
    ids = plant(store, 'MEJA', 10);
    clock.advance(700);
    typeIds(store, ids);
    expect(store.submit().reason).toBe('used');
    expect(timer.getRemaining()).toBe(T - 700);
    expect(store.getState().primaryDestroyed).toBe(4);
  });

  it('short word rejected', () => {
    const { store } = ctx;
    const ids = plant(store, 'DI', 0);
    typeIds(store, ids);
    expect(store.submit().reason).toBe('short');
  });

  it('timer reaching 0 is game over; input stops; crown unchanged', () => {
    const { store, clock } = ctx;
    const ids = store.getState().tiles.map((t) => t.id);
    store.select(ids[0]);
    clock.advance(T + 1);
    const s = store.getState();
    expect(s.status).toBe('gameover');
    expect(s.crown).toBe(0);
    expect(s.selected).toEqual([]);
    expect(store.select(ids[1])).toBe(false);
    expect(store.submit().ok).toBe(false);
  });

  it('timer keeps running while selecting', () => {
    const { store, clock, timer } = ctx;
    const ids = store.getState().tiles.map((t) => t.id);
    clock.advance(1000); store.select(ids[0]);
    clock.advance(1000); store.select(ids[1]);
    expect(timer.getRemaining()).toBe(T - 2000);
  });

  it('full round: 36 primaries -> 36 chicks -> stage clear -> crown +1 exactly once', async () => {
    const { store, clock } = ctx;
    const events = [];
    store.onEvent((e) => events.push(e));
    const all = [];
    // 9 words x 4 primaries
    for (let k = 0; k < 9; k++) {
      const s = store.getState();
      const prim = s.tiles.map((t, i) => ({ t, i })).filter((x) => x.t.kind === 'primary').slice(0, 4);
      const words = ['MEJA', 'BUKU', 'BAJU', 'KAKI', 'MATA', 'SAPI', 'RUSA', 'KUDA', 'ROTI'];
      const tiles = s.tiles.map((t) => ({ ...t }));
      prim.forEach((x, j) => { tiles[x.i].letter = words[k][j]; });
      store.__setTilesForTest(tiles);
      typeIds(store, prim.map((x) => x.t.id));
      clock.advance(500);
      const r = store.submit();
      expect(r.ok).toBe(true);
      all.push(...events.filter((e) => e.type === 'accepted').pop().chicks);
    }
    let s = store.getState();
    expect(s.primaryDestroyed).toBe(36);
    expect(s.tiles.every((t) => t.kind === 'secondary')).toBe(true);
    expect(s.status).toBe('finishing');
    clock.advance(10000); // timer is stopped while chicks fly
    expect(store.getState().status).toBe('finishing');
    all.slice(0, 35).forEach((c) => store.chickArrived(c.id));
    expect(store.getState().status).toBe('finishing'); // not before all chicks arrive
    store.chickArrived(all[35].id);
    store.chickArrived(all[35].id);
    s = store.getState();
    expect(s.status).toBe('cleared');
    expect(s.crown).toBe(1);
    expect(events.filter((e) => e.type === 'cleared')).toHaveLength(1);
    expect(store.nextRound()).toBe(true);
    s = store.getState();
    expect(s.round).toBe(2);
    expect(s.usedWords).toEqual([]);
    expect(s.tiles.every((t) => t.kind === 'primary')).toBe(true);
    expect(s.crown).toBe(1);
    expect(s.bookCount).toBe(9);
    // words from previous round may be reused
    const ids = plant(store, 'MEJA', 0);
    typeIds(store, ids);
    expect(store.submit().ok).toBe(true);
    expect(store.getState().bookCount).toBe(9); // already in book
  });

  it('game over -> ULANGI RONDE restarts same round number with 36 primary', () => {
    const { store, clock } = ctx;
    const ids = plant(store, 'MEJA', 0);
    typeIds(store, ids);
    store.submit();
    clock.advance(T + 100);
    expect(store.getState().status).toBe('gameover');
    expect(store.getState().bookCount).toBe(1);
    expect(store.restartRound()).toBe(true);
    const s = store.getState();
    expect(s.round).toBe(1);
    expect(s.status).toBe('playing');
    expect(s.primaryDestroyed).toBe(0);
    expect(s.usedWords).toEqual([]);
    expect(s.tiles.every((t) => t.kind === 'primary')).toBe(true);
    expect(s.bookCount).toBe(1);
  });

  it('stale chicks from a previous attempt are ignored', () => {
    const { store, clock } = ctx;
    const events = [];
    store.onEvent((e) => events.push(e));
    const ids = plant(store, 'MEJA', 0);
    typeIds(store, ids); store.submit();
    clock.advance(T + 100);
    store.restartRound();
    const old = events.find((e) => e.type === 'accepted').chicks;
    old.forEach((c) => expect(store.chickArrived(c.id)).toBe(false));
    expect(store.getState().chicksCollected).toBe(0);
  });
});

describe('timer waits for the first tap at the start of a level', () => {
  it('MAIN: full bar, not running, no game over until a tile is tapped', async () => {
    const { store, timer, clock } = await makeStore({ kick: false });
    expect(store.getState().waitingForTap).toBe(true);
    expect(timer.isRunning()).toBe(false);
    expect(timer.getRemaining()).toBe(T);
    clock.advance(T * 5);
    expect(store.getState().status).toBe('playing');
    store.select(store.getState().tiles[3].id);
    expect(store.getState().waitingForTap).toBe(false);
    expect(timer.isRunning()).toBe(true);
    clock.advance(T + 1);
    expect(store.getState().status).toBe('gameover');
  });

  it('background while waiting keeps waiting; while running restarts full', async () => {
    const { store, timer, clock } = await makeStore({ kick: false });
    store.pause(); clock.advance(T * 2); store.resume();
    expect(timer.isRunning()).toBe(false);
    store.select(store.getState().tiles[0].id);
    clock.advance(1000);
    store.pause(); clock.advance(T * 2); store.resume();
    expect(timer.isRunning()).toBe(true);
    expect(timer.getRemaining()).toBe(T);
  });

  it('ULANGI RONDE and LANJUTKAN wait for the first tap again', async () => {
    const { store, timer, clock } = await makeStore();
    clock.advance(T + 1);
    expect(store.getState().status).toBe('gameover');
    store.restartRound();
    expect(store.getState().waitingForTap).toBe(true);
    clock.advance(T * 3);
    expect(store.getState().status).toBe('playing');
    // force a cleared round, then continue
    store.__forceRoundForTest({ status: 'cleared' });
    store.nextRound();
    expect(store.getState().waitingForTap).toBe(true);
    expect(timer.isRunning()).toBe(false);
    clock.advance(T * 3);
    expect(store.getState().status).toBe('playing');
  });
});

describe('I. IndexedDB persistence', () => {
  it('saves and restores round, used words, chicks, crown and book', async () => {
    const name = 'test-' + Math.random();
    const storage = await createIdbStorage({ name });
    const { store } = await makeStore({ storage });
    const ids = plant(store, 'MEJA', 0);
    typeIds(store, ids);
    const events = [];
    store.onEvent((e) => events.push(e));
    store.submit();
    store.chickArrived(events[0].chicks[0].id); // 1 arrived, 3 still flying
    const sel = store.getState().tiles[20].id;
    store.select(sel);
    const before = store.getState();
    await storage.flush();
    storage.close();

    const storage2 = await createIdbStorage({ name });
    const { store: s2 } = await makeStore({ storage: storage2 });
    const after = s2.getState();
    expect(after.tiles).toEqual(before.tiles);
    expect(after.usedWords).toEqual(['MEJA']);
    expect(after.primaryDestroyed).toBe(4);
    expect(after.chicksCollected).toBe(4); // in-flight chicks settled
    expect(after.bookCount).toBe(1);
    expect(after.selected).toEqual([sel]);
    expect(after.round).toBe(1);
    storage2.close();
  });

  it('refresh after stage clear never awards a second crown; finishing state completes once', async () => {
    const name = 'test-' + Math.random();
    let storage = await createIdbStorage({ name });
    let { store } = await makeStore({ storage });
    // simulate: all 36 broken, chicks still flying, app closed
    const s = store.getState();
    store.__forceRoundForTest({ primaryDestroyed: 36, chicksCollected: 30, status: 'finishing', tiles: s.tiles.map((t) => ({ ...t, kind: 'secondary' })) });
    await storage.flush(); storage.close();

    storage = await createIdbStorage({ name });
    ({ store } = await makeStore({ storage }));
    expect(store.getState().status).toBe('cleared');
    expect(store.getState().crown).toBe(1);
    await storage.flush(); storage.close();

    storage = await createIdbStorage({ name });
    ({ store } = await makeStore({ storage }));
    expect(store.getState().status).toBe('cleared');
    expect(store.getState().crown).toBe(1);
    store.nextRound();
    expect(store.getState().round).toBe(2);
    await storage.flush(); storage.close();

    storage = await createIdbStorage({ name });
    ({ store } = await makeStore({ storage }));
    expect(store.getState().round).toBe(2);
    expect(store.getState().crown).toBe(1);
    storage.close();
  });

  it('game over is restored as game over', async () => {
    const name = 'test-' + Math.random();
    let storage = await createIdbStorage({ name });
    const c = fakeClock();
    let { store } = await makeStore({ storage, clock: c });
    c.advance(T + 500);
    expect(store.getState().status).toBe('gameover');
    await storage.flush(); storage.close();
    storage = await createIdbStorage({ name });
    ({ store } = await makeStore({ storage }));
    expect(store.getState().status).toBe('gameover');
    storage.close();
  });

  it('reset clears crown, book and round', async () => {
    const name = 'test-' + Math.random();
    const storage = await createIdbStorage({ name });
    const { store } = await makeStore({ storage });
    const ids = plant(store, 'MEJA', 0);
    typeIds(store, ids); store.submit();
    store.setAudio({ bgm: false });
    await store.resetAll();
    const s = store.getState();
    expect(s.bookCount).toBe(0);
    expect(s.crown).toBe(0);
    expect(s.round).toBe(1);
    expect(s.audio.bgm).toBe(true);
    const data = await storage.loadAll();
    expect(data.book).toEqual([]);
    storage.close();
  });
});
