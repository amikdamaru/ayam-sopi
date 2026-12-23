import { LETTERS } from '../config.js';

/** Letter frequency (A–Z) counted over every word in the dictionary. */
export function letterFrequencies(words) {
  const counts = new Array(26).fill(0);
  for (const w of words) for (let i = 0; i < w.length; i++) counts[w.charCodeAt(i) - 65]++;
  const total = counts.reduce((a, b) => a + b, 0) || 1;
  return counts.map((c) => c / total);
}

/**
 * Weighted random letter generator.
 * Rare letters keep a small chance; a soft cap avoids flooding the board with
 * the same hard letter (e.g. several Q/X/Z at once).
 */
export function createLetterGenerator(freqs, random = Math.random) {
  // smooth so that every letter can appear, but rare ones stay rare
  const weights = freqs.map((f) => f + 0.0015);
  const total = weights.reduce((a, b) => a + b, 0);
  const cdf = [];
  let acc = 0;
  for (const w of weights) { acc += w / total; cdf.push(acc); }

  const pickRaw = () => {
    const r = random();
    let lo = 0, hi = 25;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cdf[mid] < r) lo = mid + 1; else hi = mid; }
    return LETTERS[lo];
  };

  // max copies of a letter on the board, scaled from its frequency
  const caps = {};
  freqs.forEach((f, i) => { caps[LETTERS[i]] = f < 0.01 ? 1 : f < 0.03 ? 3 : f < 0.06 ? 5 : 8; });

  /** @param {Record<string, number>} [boardCounts] current letters on the board */
  function next(boardCounts) {
    for (let tries = 0; tries < 12; tries++) {
      const l = pickRaw();
      if (!boardCounts || (boardCounts[l] ?? 0) < caps[l]) return l;
    }
    return pickRaw();
  }
  return { next, pickRaw, caps, cdf };
}
