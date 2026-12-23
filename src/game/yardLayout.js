/**
 * 36 chick slots around the mother hen, in % of the yard stage (2.1:1).
 * x = centre, y = bottom edge, r = small tilt. Two low, wide piles beside the
 * mother (6/5/4 per side) + a front row of 6 at her feet.
 * Filled round-robin (left, right, front) so the flock grows evenly.
 * Positions are jittered with a fixed seed: natural-looking but stable between renders.
 */
export const CHICK_W = 10.5; // % of stage width
const ROWS = [
  { n: 6, y: 101, spacing: 5.4 },
  { n: 5, y: 90, spacing: 5.6 },
  { n: 4, y: 79, spacing: 5.8 },
];

function rng(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}
const rand = rng(20240607);
const jitter = (a) => (rand() - 0.5) * 2 * a;

function pile(centre, outward) {
  const out = [];
  ROWS.forEach(({ n, y, spacing }, r) => {
    const row = [];
    for (let k = 0; k < n; k++) {
      const off = (k - (n - 1) / 2) * spacing;
      row.push({ x: centre + off + outward * r * 1.2 + jitter(0.9), y: y + jitter(1.6), r: jitter(7) });
    }
    row.sort((a, b) => Math.abs(a.x - 50) - Math.abs(b.x - 50)); // nearest the mother first
    out.push(...row);
  });
  return out;
}

function frontRow() {
  const row = [];
  for (let k = 0; k < 6; k++) row.push({ x: 35 + k * 6 + jitter(0.8), y: 102 + jitter(1), r: jitter(6) });
  return row.sort((a, b) => Math.abs(a.x - 50) - Math.abs(b.x - 50));
}

export const SLOTS = (() => {
  const lists = [pile(18, -1), pile(82, 1), frontRow()];
  const out = [];
  let i = 0;
  while (out.length < 36) {
    const l = lists[i % 3];
    if (l.length) out.push(l.shift());
    i++;
  }
  return out.map((s, k) => ({ ...s, z: 60 + Math.round(s.y), k }));
})();
