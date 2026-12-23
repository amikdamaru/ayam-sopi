import { useEffect, useRef, useState } from 'react';
import Game from './components/Game.jsx';
import { loadDictionary } from './services/dictionary.js';
import { createStorage } from './services/storage.js';
import { createAudioManager } from './services/audio.js';
import { createLetterGenerator } from './game/letters.js';
import { createTimer } from './game/timer.js';
import { createGameStore } from './game/store.js';
import { allImageUrls, MOTHER_IMAGES } from './config.js';
import { Leaf } from './components/Icons.jsx';

function preloadImages(urls, onEach) {
  return Promise.all(urls.map((src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(() => { onEach(); resolve(); }); };
    img.onerror = () => reject(new Error(`Gambar gagal dimuat: ${src}`));
    img.src = src;
  })));
}

export default function App() {
  const [phase, setPhase] = useState('loading'); // loading | ready | playing | error
  const [progress, setProgress] = useState({ dict: 0, img: 0 });
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const ctx = useRef(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const urls = allImageUrls();
        let done = 0;
        const [dictionary, storage] = await Promise.all([
          loadDictionary((p) => !cancelled && setProgress((s) => ({ ...s, dict: p }))),
          createStorage(),
          preloadImages(urls, () => { done++; if (!cancelled) setProgress((s) => ({ ...s, img: done / urls.length })); }),
        ]);
        if (cancelled) return;
        setProgress({ dict: 1, img: 1 });
        const generator = createLetterGenerator(dictionary.frequencies);
        const timer = createTimer();
        const store = createGameStore({ dictionary, storage, timer, generator });
        const { restored } = await store.init();
        const audio = createAudioManager();
        audio.apply(store.getState().audio);
        ctx.current = { store, audio, storageKind: storage.kind, dictionary };
        if (new URLSearchParams(location.search).has('debug')) window.__ayam = { store, timer };
        setInfo({ words: dictionary.size, restored, round: store.getState().round, status: store.getState().status });
        setPhase('ready');
      } catch (e) {
        console.error(e);
        if (!cancelled) { setError(e.message || String(e)); setPhase('error'); }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (phase === 'playing') {
    const { store, audio, storageKind } = ctx.current;
    return <Game store={store} audio={audio} storageKind={storageKind} />;
  }

  const pct = Math.round(((progress.dict * 0.6) + (progress.img * 0.4)) * 100);
  const start = () => {
    const { store, audio } = ctx.current;
    audio.unlock(); // user gesture: allows audio on Android
    setPhase('playing');
    store.start();
  };

  return (
    <div className="loading">
      <div className="title-row">
        <Leaf className="leaf" />
        <h1 className="title">AYAM SOPI</h1>
        <Leaf className="leaf" flip />
      </div>
      <p className="tagline">Susun kata, kumpulkan anak ayam!</p>
      <img className="loading-mother" src={MOTHER_IMAGES.idle} alt="" draggable={false} />
      {phase === 'error' ? (
        <div className="load-error" role="alert">
          <b>Gagal memuat permainan</b>
          <p>{error}</p>
          <p>Periksa koneksi untuk pemuatan pertama, lalu coba lagi.</p>
          <button className="btn btn-primary" onClick={() => location.reload()}>COBA LAGI</button>
        </div>
      ) : phase === 'ready' ? (
        <>
          <p className="load-info">Kamus siap: {info.words.toLocaleString('id-ID')} kata</p>
          <button className="btn btn-primary btn-big" onClick={start} autoFocus>
            {info.restored && info.status === 'playing' ? `LANJUT RONDE ${info.round}` : 'MAIN'}
          </button>
          <p className="how">Ketuk huruf untuk menyusun kata (min. 3 huruf, minimal 1 huruf kuning), lalu tekan ➜. Waktu 17 detik per kata, dan baru berjalan saat kamu mengetuk huruf pertama.</p>
        </>
      ) : (
        <>
          <div className="bar load-bar"><div className="bar-fill yellow" style={{ transform: `scaleX(${pct / 100})` }} /></div>
          <p className="load-info">{progress.dict < 1 ? 'Memuat kamus KBBI…' : 'Menyiapkan papan…'} {pct}%</p>
        </>
      )}
    </div>
  );
}
