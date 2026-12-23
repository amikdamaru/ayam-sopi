// Normalises the KBBI word list into the gameplay dictionary (public/dict/kbbi.txt).
// Only technical normalisation: trim, uppercase, drop empties/duplicates and entries
// that cannot be built from A–Z tiles. No stemming, no affix generation.
import fs from 'node:fs';

const SRC = 'data/kbbi/WordList-ID-KBBI-0.050.txt';
const OUT = 'public/dict/kbbi.txt';

export function normalizeWordList(text) {
  const set = new Set();
  let dropped = 0;
  for (const line of text.split(/\r?\n/)) {
    const w = line.trim().normalize('NFC').toUpperCase();
    if (!w) continue;
    if (!/^[A-Z]+$/.test(w)) { dropped++; continue; }
    set.add(w);
  }
  return { words: [...set].sort(), dropped };
}

const { words, dropped } = normalizeWordList(fs.readFileSync(SRC, 'utf8'));
fs.writeFileSync(OUT, words.join('\n') + '\n');
console.log(`dictionary: ${words.length} words (${dropped} non A–Z entries dropped), ${fs.statSync(OUT).size} bytes -> ${OUT}`);
