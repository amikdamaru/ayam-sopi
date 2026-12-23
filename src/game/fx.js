import { BABY_IMAGES, tileImage } from '../config.js';

/**
 * Imperative visual effects drawn in a fixed overlay (pointer-events: none):
 *  - tile anticipation + break (CSS keyframes) at the tile's real screen position
 *  - particles (Web Animations API)
 *  - chicks flying on a curved path to their slot next to the mother
 * Effects never change game progress; a chick only reports its arrival through
 * `onArrive`, which the store treats idempotently.
 */
export function createFx(layer) {
  const live = new Set();
  const timers = new Set();
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const later = (fn, ms) => {
    const h = setTimeout(() => { timers.delete(h); fn(); }, ms);
    timers.add(h);
    return h;
  };
  const track = (el) => { live.add(el); return el; };
  const drop = (el) => { live.delete(el); el.remove(); };

  function breakTile(rect, tile, delay = 0) {
    const ghost = track(document.createElement('img'));
    ghost.src = tileImage(tile.kind, tile.letter);
    ghost.className = 'fx-ghost';
    ghost.draggable = false;
    Object.assign(ghost.style, {
      left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
      animationDelay: `${delay}ms`,
    });
    layer.appendChild(ghost);
    later(() => drop(ghost), 520 + delay);
    if (!reduced) later(() => particles(rect, tile.kind), 170 + delay);
  }

  function particles(rect, kind) {
    const colors = kind === 'primary'
      ? ['#FFD54A', '#FFB830', '#F59E2A', '#FFE69A']
      : ['#C9A7F2', '#A97FE8', '#E2CFFB', '#8E62D9'];
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const n = 8;
    for (let i = 0; i < n; i++) {
      const p = track(document.createElement('div'));
      p.className = 'fx-particle';
      const size = rect.width * (0.09 + Math.random() * 0.08);
      Object.assign(p.style, {
        left: `${cx - size / 2}px`, top: `${cy - size / 2}px`, width: `${size}px`, height: `${size}px`,
        background: colors[i % colors.length],
        borderRadius: i % 3 === 0 ? '2px' : '50%',
      });
      layer.appendChild(p);
      const ang = (Math.PI * 2 * i) / n + Math.random() * 0.6;
      const dist = rect.width * (0.55 + Math.random() * 0.5);
      const dx = Math.cos(ang) * dist;
      const dy = Math.sin(ang) * dist - rect.width * 0.15;
      const anim = p.animate(
        [
          { transform: 'translate(0,0) scale(1) rotate(0deg)', opacity: 1 },
          { transform: `translate(${dx}px, ${dy + rect.width * 0.35}px) scale(0.3) rotate(${180 + Math.random() * 180}deg)`, opacity: 0 },
        ],
        { duration: 420 + Math.random() * 160, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' },
      );
      anim.onfinish = () => drop(p);
    }
  }

  /**
   * @param {object} o
   * @param {DOMRect} o.from   tile rect
   * @param {{x:number,y:number,w:number}} o.to  slot centre/width (viewport px)
   */
  function flyChick({ from, to, delay = 0, duration = 950, onArrive }) {
    let arrived = false;
    const arrive = () => { if (arrived) return; arrived = true; onArrive?.(); };

    const wrap = track(document.createElement('div'));
    wrap.className = 'fx-chick';
    const w0 = from.width * 0.95;
    const h0 = w0 * (216 / 256);
    Object.assign(wrap.style, { width: `${w0}px`, height: `${h0}px`, left: '0px', top: '0px', opacity: '0' });
    const img = document.createElement('img');
    img.src = BABY_IMAGES.flapping;
    img.draggable = false;
    img.alt = '';
    wrap.appendChild(img);
    layer.appendChild(wrap);

    const sx = from.left + from.width / 2 - w0 / 2;
    const sy = from.top + from.height / 2 - h0 / 2;
    const ex = to.x - w0 / 2;
    const ey = to.y - h0 / 2;
    const endScale = to.w / w0;
    // quadratic Bézier with the control point above both ends -> smooth arc
    const cx = (sx + ex) / 2 + (Math.random() - 0.5) * from.width * 1.6;
    const cy = Math.min(sy, ey) - from.width * (1.2 + Math.random() * 0.8);
    const frames = [];
    frames.push({ offset: 0, transform: `translate(${sx}px, ${sy}px) scale(0.35)`, opacity: 0 });
    frames.push({ offset: 0.1, transform: `translate(${sx}px, ${sy - from.height * 0.25}px) scale(1.2)`, opacity: 1 });
    frames.push({ offset: 0.18, transform: `translate(${sx}px, ${sy - from.height * 0.3}px) scale(1.05)`, opacity: 1 });
    const steps = 12;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = (1 - t) * (1 - t) * sx + 2 * (1 - t) * t * cx + t * t * ex;
      const y0 = sy - from.height * 0.3;
      const y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * ey;
      const s = 1.05 + (endScale - 1.05) * t;
      frames.push({ offset: 0.18 + 0.82 * t, transform: `translate(${x}px, ${y}px) scale(${s})`, opacity: 1 });
    }
    const anim = wrap.animate(frames, {
      duration: reduced ? 300 : duration,
      delay,
      easing: 'cubic-bezier(.45,.05,.35,1)',
      fill: 'both',
    });
    anim.onfinish = () => { arrive(); drop(wrap); };
    anim.oncancel = () => drop(wrap);
    // safety net: progress never depends on an animation event being delivered
    later(() => { arrive(); if (live.has(wrap)) drop(wrap); }, delay + duration + 800);
  }

  /** A letter tile travelling between the selected section and its grid cell. */
  function flyTile({ tile, from, to, duration = 170 }) {
    if (!tile || reduced) return;
    const el = track(document.createElement('img'));
    el.src = tileImage(tile.kind, tile.letter);
    el.className = 'fx-tile';
    el.draggable = false;
    Object.assign(el.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px` });
    layer.appendChild(el);
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const s = from.width / to.width;
    const a = el.animate(
      [{ transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transform: 'none' }],
      { duration, easing: 'cubic-bezier(.3,.8,.4,1)', fill: 'forwards' },
    );
    a.onfinish = () => drop(el);
    later(() => { if (live.has(el)) drop(el); }, duration + 300);
  }

  return {
    flyTile,
    breakTiles(list) {
      list.forEach(({ rect, tile }, i) => rect && breakTile(rect, tile, i * 25));
    },
    flyChick,
    clear() {
      timers.forEach((h) => clearTimeout(h));
      timers.clear();
      live.forEach((el) => el.remove());
      live.clear();
    },
  };
}
