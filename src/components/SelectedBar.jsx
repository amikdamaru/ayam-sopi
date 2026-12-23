import { useLayoutEffect, useRef } from 'react';
import { tileImage } from '../config.js';
import { ArrowIcon } from './Icons.jsx';

const tap = (fn) => ({
  onPointerDown: (e) => { if (e.button === 0 || e.pointerType !== 'mouse') { e.preventDefault(); fn(); } },
  onClick: (e) => { if (e.detail === 0) fn(); }, // keyboard
});

export default function SelectedBar({ tiles, waiting, flyFrom, onDeselect, onSubmit, shakeKey, toast, disabled }) {
  const box = useRef(null);
  // a freshly picked tile starts at its grid cell and travels to its place in the bar
  useLayoutEffect(() => {
    const pending = flyFrom?.current;
    if (!pending?.size || !box.current) return;
    for (const [id, from] of pending) {
      const btn = box.current.querySelector(`.sel-tile[data-id="${id}"]`);
      const img = btn?.querySelector('img');
      if (!img) continue;
      const to = btn.getBoundingClientRect();
      const dx = from.left + from.width / 2 - (to.left + to.width / 2);
      const dy = from.top + from.height / 2 - (to.top + to.height / 2);
      // travel in the unclipped FX layer (the bar clips its overflow), then reveal the real tile
      const layer = document.querySelector('.fx-layer');
      if (!layer) continue;
      const clone = img.cloneNode();
      clone.className = 'fx-tile';
      Object.assign(clone.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`, animation: 'none' });
      layer.appendChild(clone);
      img.style.visibility = 'hidden';
      const done = () => { clone.remove(); img.style.visibility = ''; };
      const anim = clone.animate(
        [{ transform: `translate(${dx}px, ${dy}px) scale(${from.width / to.width})` }, { transform: 'none' }],
        { duration: 170, easing: 'cubic-bezier(.3,.8,.4,1)' },
      );
      anim.onfinish = done;
      anim.oncancel = done;
      setTimeout(done, 450); // never leave a tile hidden
    }
    pending.clear();
  }, [tiles, flyFrom]);

  return (
    <div className={`selected-bar ${shakeKey ? 'shake' : ''}`} key={shakeKey} ref={box}>
      {toast && <div className={`toast ${toast.tone}`} key={toast.key}>{toast.text}</div>}
      <div className="sel-tiles" style={{ '--n': Math.max(tiles.length, 4) }}>
        {tiles.length === 0 && (
          <div className="sel-empty">{waiting ? 'Siapkan strategi — waktu mulai saat huruf pertama diketuk' : 'Ketuk huruf untuk menyusun kata'}</div>
        )}
        {tiles.map((t) => (
          <button key={t.id} data-id={t.id} className="sel-tile" aria-label={`Kembalikan ${t.letter}`} {...tap(() => onDeselect(t.id))}>
            <img src={tileImage(t.kind, t.letter)} alt={t.letter} draggable={false} />
          </button>
        ))}
      </div>
      <button className="submit-btn" aria-label="Kirim kata" disabled={disabled} {...tap(onSubmit)}>
        <ArrowIcon />
      </button>
    </div>
  );
}
