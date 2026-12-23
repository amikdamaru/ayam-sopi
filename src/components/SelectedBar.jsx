import { tileImage } from '../config.js';
import { ArrowIcon } from './Icons.jsx';

const tap = (fn) => ({
  onPointerDown: (e) => { if (e.button === 0 || e.pointerType !== 'mouse') { e.preventDefault(); fn(); } },
  onClick: (e) => { if (e.detail === 0) fn(); }, // keyboard
});

export default function SelectedBar({ tiles, onDeselect, onSubmit, shakeKey, toast, disabled }) {
  return (
    <div className={`selected-bar ${shakeKey ? 'shake' : ''}`} key={shakeKey}>
      {toast && <div className={`toast ${toast.tone}`} key={toast.key}>{toast.text}</div>}
      <div className="sel-tiles" style={{ '--n': Math.max(tiles.length, 4) }}>
        {tiles.length === 0 && <div className="sel-empty">Ketuk huruf untuk menyusun kata</div>}
        {tiles.map((t) => (
          <button key={t.id} className="sel-tile" aria-label={`Kembalikan ${t.letter}`} {...tap(() => onDeselect(t.id))}>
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
