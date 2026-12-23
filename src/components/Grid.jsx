import { forwardRef, memo, useImperativeHandle, useRef } from 'react';
import { tileImage } from '../config.js';

const Tile = memo(function Tile({ tile, picked, rise, onPick }) {
  const pick = () => onPick(tile.id);
  return (
    <button
      className={`tile ${tile.kind} ${picked ? 'picked' : ''} ${rise ? 'rise' : ''}`}
      aria-label={`${tile.letter}${tile.kind === 'primary' ? '' : ' (ungu)'}${picked ? ' — ketuk untuk mengembalikan' : ''}`}
      aria-pressed={picked}
      onPointerDown={(e) => { if (e.button === 0 || e.pointerType !== 'mouse') { e.preventDefault(); pick(); } }}
      onClick={(e) => { if (e.detail === 0) pick(); }}
    >
      <img src={tileImage(tile.kind, tile.letter)} alt="" draggable={false} />
    </button>
  );
});

/** 6×6 CSS grid. Cells never move; only the tile inside a cell is replaced. */
const Grid = forwardRef(function Grid({ tiles, selected, spawned, onPick, locked }, ref) {
  const cells = useRef([]);
  useImperativeHandle(ref, () => ({
    cellRect: (i) => cells.current[i]?.getBoundingClientRect(),
  }));
  const sel = new Set(selected);
  return (
    <div className={`grid ${locked ? 'locked' : ''}`} role="grid" aria-label="Papan huruf">
      {tiles.map((t, i) => (
        <div className={`cell ${sel.has(t.id) ? 'vacant' : ''}`} key={i} ref={(el) => (cells.current[i] = el)}>
          <Tile key={t.id} tile={t} picked={sel.has(t.id)} rise={spawned.has(t.id)} onPick={onPick} />
        </div>
      ))}
    </div>
  );
});
export default Grid;
