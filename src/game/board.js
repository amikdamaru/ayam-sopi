import { GRID_SIZE, MIN_WORD_LENGTH } from '../config.js';

const MAX_INDEX_LEN = 9; // longer words are never needed to prove a board is playable

/**
 * Pre-computes letter counts of dictionary words (3..9 letters) for fast
 * "can this word be built from the board?" checks.
 */
export function buildWordIndex(words) {
  const list = words.filter((w) => w.length >= MIN_WORD_LENGTH && w.length <= MAX_INDEX_LEN);
  // short words first: they are the easiest to spot and to construct
  list.sort((a, b) => a.length - b.length);
  const counts = new Uint8Array(list.length * 26);
  list.forEach((w, i) => {
    for (let j = 0; j < w.length; j++) counts[i * 26 + w.charCodeAt(j) - 65]++;
  });
  return { words: list, counts };
}

export function letterCounts(tiles) {
  const c = new Uint8Array(26);
  for (const t of tiles) if (t) c[t.letter.charCodeAt(0) - 65]++;
  return c;
}

const countsRecord = (tiles) => {
  const r = {};
  for (const t of tiles) if (t) r[t.letter] = (r[t.letter] ?? 0) + 1;
  return r;
};

/**
 * Finds one dictionary word that can be formed with the tiles on the board.
 * When the board still has primary tiles, the word must contain at least one
 * letter that is available on a primary tile (that tile can then be used for it).
 */
export function findPlayableWord(tiles, index, { maxLen = MAX_INDEX_LEN, start = 0 } = {}) {
  const board = letterCounts(tiles);
  const primaryLetters = new Uint8Array(26);
  let hasPrimary = false;
  for (const t of tiles) if (t && t.kind === 'primary') { primaryLetters[t.letter.charCodeAt(0) - 65] = 1; hasPrimary = true; }
  const n = index.words.length;
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    const w = index.words[i];
    if (w.length > maxLen) continue;
    const base = i * 26;
    let ok = true, usesPrimary = !hasPrimary;
    for (let c = 0; c < 26; c++) {
      const need = index.counts[base + c];
      if (need > board[c]) { ok = false; break; }
      if (need && primaryLetters[c]) usesPrimary = true;
    }
    if (ok && usesPrimary) return w;
  }
  return null;
}

let idCounter = 0;
export function makeTileId(seq) {
  return `t${seq}-${(idCounter++).toString(36)}`;
}

/** 36 fresh primary tiles; regenerated until at least one word is playable. */
export function createRoundTiles({ generator, index, nextSeq = 0 }) {
  let seq = nextSeq;
  let tiles;
  for (let attempt = 0; attempt < 40; attempt++) {
    tiles = new Array(GRID_SIZE);
    const counts = {};
    for (let i = 0; i < GRID_SIZE; i++) {
      const letter = generator.next(counts);
      counts[letter] = (counts[letter] ?? 0) + 1;
      tiles[i] = { id: makeTileId(seq++), letter, kind: 'primary' };
    }
    if (findPlayableWord(tiles, index)) break;
  }
  const fixed = makePlayable(tiles, { generator, index, fresh: allIndices() });
  return { tiles: fixed.tiles, nextSeq: seq };
}

const allIndices = () => Array.from({ length: GRID_SIZE }, (_, i) => i);

/**
 * Replaces the tiles at `indices` with new SECONDARY tiles. Other tiles are untouched.
 * If the resulting board has no playable word, only the new tiles' letters are
 * regenerated (and, as a last resort, as few other secondary tiles as needed).
 */
export function replaceWithSecondary(tiles, indices, { generator, index, nextSeq, random = Math.random }) {
  let seq = nextSeq;
  const out = tiles.slice();
  const removed = new Set(indices);
  const counts = countsRecord(out.filter((_, i) => !removed.has(i)));
  for (const i of indices) {
    const letter = generator.next(counts);
    counts[letter] = (counts[letter] ?? 0) + 1;
    out[i] = { id: makeTileId(seq++), letter, kind: 'secondary' };
  }
  const fixed = makePlayable(out, { generator, index, fresh: indices, random });
  return { tiles: fixed.tiles, nextSeq: seq, changed: fixed.changed };
}

/**
 * Guarantees at least one playable word while changing as little as possible.
 * 1. re-roll only the `fresh` tiles a few times;
 * 2. constructively plant a short word: fill its missing letters into fresh
 *    tiles first, then into surplus secondary tiles, then (last resort) primary ones.
 * Tile ids, kinds and positions never change, only letters.
 */
export function makePlayable(tiles, { generator, index, fresh = [], random = Math.random }) {
  if (findPlayableWord(tiles, index)) return { tiles, changed: [] };
  let out = tiles.slice();
  const changed = new Set();

  if (fresh.length) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const freshSet = new Set(fresh);
      const counts = countsRecord(out.filter((_, i) => !freshSet.has(i)));
      for (const i of fresh) {
        const letter = generator.next(counts);
        counts[letter] = (counts[letter] ?? 0) + 1;
        out[i] = { ...out[i], letter };
        changed.add(i);
      }
      if (findPlayableWord(out, index)) return { tiles: out, changed: [...changed] };
    }
  }

  // constructive fallback
  const primaryLetters = new Set(out.filter((t) => t.kind === 'primary').map((t) => t.letter));
  const board = letterCounts(out);
  const n = index.words.length;
  const start = Math.floor(random() * n);
  let best = null;
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    const w = index.words[i];
    if (w.length > 5) continue;
    if (primaryLetters.size && ![...w].some((l) => primaryLetters.has(l))) continue;
    let missing = 0;
    for (let c = 0; c < 26; c++) missing += Math.max(0, index.counts[i * 26 + c] - board[c]);
    if (!best || missing < best.missing) best = { word: w, missing, i };
    if (missing <= 1) break;
  }
  if (!best) return { tiles: out, changed: [...changed] };

  const need = {};
  for (const l of best.word) need[l] = (need[l] ?? 0) + 1;
  const have = countsRecord(out);
  const missingLetters = [];
  for (const [l, c] of Object.entries(need)) for (let j = (have[l] ?? 0); j < c; j++) missingLetters.push(l);

  // positions whose letter is surplus for the planted word
  const freshSet = new Set(fresh);
  const order = out
    .map((t, i) => ({ t, i }))
    .sort((a, b) => rank(a) - rank(b));
  function rank({ t, i }) {
    if (freshSet.has(i)) return 0;
    if (t.kind === 'secondary') return 1;
    return 2;
  }
  const remaining = { ...have };
  // keep at least one primary tile whose letter is in the word
  const keepPrimary = out.findIndex((t) => t.kind === 'primary' && need[t.letter]);
  const planted = new Set();
  for (const l of missingLetters) {
    const slot = order.find(({ t, i }) => i !== keepPrimary && !planted.has(i) && (remaining[t.letter] ?? 0) > (need[t.letter] ?? 0));
    if (!slot) break;
    remaining[slot.t.letter]--;
    remaining[l] = (remaining[l] ?? 0) + 1;
    out[slot.i] = { ...out[slot.i], letter: l };
    changed.add(slot.i);
    planted.add(slot.i);
  }
  return { tiles: out, changed: [...changed] };
}
