import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Header from './Header.jsx';
import Yard from './Yard.jsx';
import ChickProgress from './ChickProgress.jsx';
import TimerBar from './TimerBar.jsx';
import SelectedBar from './SelectedBar.jsx';
import Grid from './Grid.jsx';
import { StageClearModal, GameOverModal, SettingsModal, BookModal } from './Modals.jsx';
import { createFx } from '../game/fx.js';
import { useMotherExpression } from '../hooks/useMotherExpression.js';

const REJECT_TEXT = {
  short: 'Minimal 3 huruf',
  'no-primary': 'Pakai minimal 1 huruf kuning',
  unknown: 'Kata tidak ada di kamus',
  used: 'Kata sudah dipakai di ronde ini',
};

export default function Game({ store, audio, storageKind }) {
  const s = useSyncExternalStore(store.subscribe, store.getState);
  const gridRef = useRef(null);
  const yardRef = useRef(null);
  const fxLayer = useRef(null);
  const fx = useRef(null);
  const [mother, flashMother, resetMother] = useMotherExpression();
  const [spawned, setSpawned] = useState(() => new Set());
  const [shakeKey, setShakeKey] = useState(0);
  const [toast, setToast] = useState(null);
  const [panel, setPanel] = useState(null); // 'settings' | 'book' | null
  const toastTimer = useRef(null);

  const showToast = useCallback((text, tone = 'info', ms = 1100) => {
    clearTimeout(toastTimer.current);
    setToast({ text, tone, key: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), ms);
  }, []);

  useEffect(() => { fx.current = createFx(fxLayer.current); return () => fx.current.clear(); }, []);
  useEffect(() => { audio.apply(s.audio); }, [audio, s.audio]);

  // ---- game events -> animations / sound / expression
  useEffect(() => store.onEvent((e) => {
    switch (e.type) {
      case 'accepted': {
        audio.play('success', e.primaryCount);
        flashMother('success', 1100);
        showToast(e.isNew ? `${e.word} · kata baru +1` : e.word, 'good', 900);
        const rects = e.destroyed.map((d) => ({ rect: gridRef.current.cellRect(d.index), tile: d.tile }));
        fx.current.breakTiles(rects);
        e.chicks.forEach((c, i) => {
          const from = gridRef.current.cellRect(c.index);
          if (!from) { store.chickArrived(c.id); return; }
          fx.current.flyChick({
            from,
            to: yardRef.current.slotTarget(c.slot),
            delay: 140 + i * 85 + Math.random() * 35,
            onArrive: () => { if (store.chickArrived(c.id)) audio.play('peep'); },
          });
        });
        setSpawned(new Set(e.spawned));
        break;
      }
      case 'rejected':
        setShakeKey((k) => k + 1);
        if (e.reason === 'short' || e.reason === 'no-primary') {
          audio.play('soft');
        } else {
          audio.play('fail');
          flashMother('angry', 1000);
        }
        showToast(REJECT_TEXT[e.reason] ?? 'Coba lagi', 'bad');
        break;
      case 'gameover':
        audio.play('fail');
        flashMother('angry', 1600);
        break;
      case 'cleared':
        audio.play('clear');
        flashMother('success', 2500);
        break;
      case 'round-start':
        fx.current.clear();
        setSpawned(new Set());
        resetMother();
        break;
      default:
    }
  }), [store, audio, flashMother, resetMother, showToast]);

  // ---- background / foreground: pause the countdown, restart from a full bar on return
  const panelRef = useRef(panel);
  panelRef.current = panel;
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        store.pause();
        audio.setSuspended(true);
      } else {
        audio.setSuspended(false);
        if (!panelRef.current) store.resume();
      }
    };
    const onHide = () => store.pause();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onHide);
    };
  }, [store, audio]);

  // settings / book panels pause the round (the board is hidden behind them)
  const openPanel = (p) => { store.pause(); setPanel(p); };
  const closePanel = () => { setPanel(null); store.resume(); };

  // source rects of freshly picked tiles: SelectedBar flies them in from the grid
  const flyFrom = useRef(new Map());

  const onDeselect = useCallback((id) => {
    const st = store.getState();
    const index = st.tiles.findIndex((t) => t.id === id);
    const from = document.querySelector(`.sel-tile[data-id="${id}"]`)?.getBoundingClientRect();
    if (!store.deselect(id)) return;
    audio.play('untap');
    const to = gridRef.current?.cellRect(index);
    if (from && to) fx.current.flyTile({ tile: st.tiles[index], from, to });
  }, [store, audio]);

  /** Grid tap: pick a tile, or return it if it is already in the selected section. */
  const onPick = useCallback((id) => {
    if (store.getState().selected.includes(id)) { onDeselect(id); return; }
    const index = store.getState().tiles.findIndex((t) => t.id === id);
    const rect = gridRef.current?.cellRect(index);
    if (store.select(id)) {
      if (rect) flyFrom.current.set(id, rect);
      // a picked tile is no longer "new": returning it must not replay the rise-in entrance
      setSpawned((prev) => { if (!prev.has(id)) return prev; const n = new Set(prev); n.delete(id); return n; });
      audio.play('tap', store.getState().selected.length - 1);
    }
  }, [store, audio, onDeselect]);
  const onSubmit = useCallback(() => { store.submit(); }, [store]);

  const byId = useMemo(() => new Map(s.tiles.map((t) => [t.id, t])), [s.tiles]);
  const selectedTiles = s.selected.map((id) => byId.get(id)).filter(Boolean);
  const locked = s.status !== 'playing';

  return (
    <div className={`app ${panel ? 'blurred' : ''}`}>
      <Header crown={s.crown} round={s.round} bookCount={s.bookCount} onSettings={() => openPanel('settings')} onBook={() => openPanel('book')} />
      <Yard ref={yardRef} chicks={s.chicksCollected} expression={mother.expr} exprKey={mother.key} />
      <ChickProgress collected={s.chicksCollected} />
      <TimerBar timer={store.getTimer()} waiting={s.waitingForTap && s.status === 'playing'} />
      <SelectedBar tiles={selectedTiles} waiting={s.waitingForTap && s.status === 'playing'} flyFrom={flyFrom} onDeselect={onDeselect} onSubmit={onSubmit} shakeKey={shakeKey} toast={toast} disabled={locked} />
      <Grid ref={gridRef} tiles={s.tiles} selected={s.selected} spawned={spawned} onPick={onPick} locked={locked} />
      <div className="fx-layer" ref={fxLayer} aria-hidden="true" />

      {s.status === 'cleared' && !panel && (
        <StageClearModal crown={s.crown} round={s.round} onContinue={() => store.nextRound()} />
      )}
      {s.status === 'gameover' && !panel && (
        <GameOverModal round={s.round} chicks={s.chicksCollected} words={s.usedWords.length} onRetry={() => store.restartRound()} />
      )}
      {panel === 'settings' && (
        <SettingsModal
          audio={s.audio}
          storageKind={storageKind}
          onAudio={(a) => store.setAudio(a)}
          onClose={closePanel}
          onOpenBook={() => setPanel('book')}
          onReset={() => store.resetAll()}
        />
      )}
      {panel === 'book' && <BookModal words={store.getBookWords()} onClose={closePanel} />}
    </div>
  );
}
