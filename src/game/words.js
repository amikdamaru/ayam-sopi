import { MIN_WORD_LENGTH } from '../config.js';

/** Canonical form of a word: trimmed, NFC, uppercase. */
export function normalizeWord(word) {
  return String(word ?? '').trim().normalize('NFC').toUpperCase();
}

/** Technical normalisation of a raw word list (one word per line). */
export function parseWordList(text) {
  const set = new Set();
  for (const line of text.split(/\r?\n/)) {
    const w = normalizeWord(line);
    if (w && /^[A-Z]+$/.test(w)) set.add(w);
  }
  return set;
}

/**
 * Validates a submission.
 * @param {object} p
 * @param {string} p.word        word formed by the selected tiles
 * @param {number} p.primaryCount number of primary tiles used
 * @param {Set<string>} p.dictionary
 * @param {Set<string>} p.usedWords words already used in this round
 * @returns {{ok: true, word: string} | {ok: false, reason: 'empty'|'short'|'no-primary'|'unknown'|'used', word: string}}
 */
export function validateSubmission({ word, primaryCount, dictionary, usedWords }) {
  const w = normalizeWord(word);
  if (!w) return { ok: false, reason: 'empty', word: w };
  if (w.length < MIN_WORD_LENGTH) return { ok: false, reason: 'short', word: w };
  if (primaryCount < 1) return { ok: false, reason: 'no-primary', word: w };
  if (!dictionary.has(w)) return { ok: false, reason: 'unknown', word: w };
  if (usedWords.has(w)) return { ok: false, reason: 'used', word: w };
  return { ok: true, word: w };
}
