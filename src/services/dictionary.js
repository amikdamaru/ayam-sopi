import { DICTIONARY_URL } from '../config.js';
import { parseWordList } from '../game/words.js';
import { letterFrequencies } from '../game/letters.js';
import { buildWordIndex } from '../game/board.js';

/**
 * Loads the local KBBI word list. Rejects when the list cannot be loaded or is empty,
 * so gameplay never starts with an empty dictionary.
 */
export async function loadDictionary(onProgress = () => {}, url = DICTIONARY_URL) {
  const res = await fetch(url, { cache: 'no-cache' }).catch(() => null);
  if (!res || !res.ok) throw new Error(`Kamus tidak dapat dimuat (${res ? res.status : 'offline'}).`);
  let text;
  const len = Number(res.headers.get('content-length')) || 0;
  if (res.body && len) {
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      onProgress(Math.min(0.95, got / len));
    }
    text = new TextDecoder().decode(concat(chunks, got));
  } else {
    text = await res.text();
  }
  return buildDictionary(text);
}

export function buildDictionary(text) {
  const set = parseWordList(text);
  if (set.size === 0) throw new Error('Kamus kosong.');
  const words = [...set];
  return {
    set,
    size: set.size,
    has: (w) => set.has(w),
    frequencies: letterFrequencies(words),
    index: buildWordIndex(words),
  };
}

function concat(chunks, total) {
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
