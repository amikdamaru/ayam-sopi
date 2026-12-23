import { BGM_URL } from '../config.js';

/**
 * Audio manager.
 * - BGM: the project's audio.mp3, looped through an <audio> element. The file is fetched
 *   once and played from a blob URL, so it works offline from the Service Worker cache.
 * - SFX: original sounds synthesised with the Web Audio API (no external files).
 * BGM volume is always kept below the SFX volume.
 */
export function createAudioManager() {
  let ctx = null;
  let sfxGain = null;
  let bgm = null;
  let bgmLoading = null;
  let settings = { bgm: true, sfx: true, bgmVolume: 0.35, sfxVolume: 0.85 };
  let unlocked = false;
  let suspended = false;

  const effectiveBgmVolume = () => Math.min(settings.bgmVolume, settings.sfxVolume * 0.6, 1) * 0.6;

  function ensureContext() {
    if (ctx) return ctx;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    sfxGain = ctx.createGain();
    sfxGain.gain.value = settings.sfxVolume;
    sfxGain.connect(ctx.destination);
    return ctx;
  }

  async function loadBgm() {
    if (bgm || bgmLoading) return bgmLoading;
    bgmLoading = (async () => {
      try {
        const res = await fetch(BGM_URL);
        if (!res.ok) throw new Error(`BGM ${res.status}`);
        const url = URL.createObjectURL(await res.blob());
        const el = new Audio();
        el.src = url;
        el.loop = true;
        el.preload = 'auto';
        el.volume = effectiveBgmVolume();
        bgm = el;
        syncBgm();
      } catch (e) {
        console.warn('BGM unavailable', e);
      }
    })();
    return bgmLoading;
  }

  function syncBgm() {
    if (!bgm) return;
    bgm.volume = effectiveBgmVolume();
    if (unlocked && settings.bgm && !suspended) {
      bgm.play().catch(() => {});
    } else {
      bgm.pause();
    }
  }

  /* ---------------------------------------------------------- synth utils */
  function tone({ type = 'sine', from, to = from, at = 0, dur = 0.12, vol = 0.3, attack = 0.005, curve = 'exp' }) {
    const c = ctx;
    const t0 = c.currentTime + at;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t0);
    if (to !== from) {
      if (curve === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
      else o.frequency.linearRampToValueAtTime(to, t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(sfxGain);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
    return o;
  }

  let noiseBuf = null;
  function noise({ at = 0, dur = 0.12, vol = 0.25, freq = 2500, q = 0.8, type = 'bandpass' }) {
    const c = ctx;
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t0 = c.currentTime + at;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(sfxGain);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  const chirp = (at, base = 2200, vol = 0.12) => {
    tone({ type: 'sine', from: base, to: base * 1.45, at, dur: 0.07, vol });
    tone({ type: 'sine', from: base * 1.3, to: base * 0.95, at: at + 0.07, dur: 0.06, vol: vol * 0.8 });
  };

  const sounds = {
    tap(n = 0) {
      const f = 620 * Math.pow(1.06, Math.min(n, 10));
      tone({ type: 'triangle', from: f, to: f * 1.5, dur: 0.07, vol: 0.28 });
      tone({ type: 'sine', from: f * 2, to: f * 2.4, dur: 0.05, vol: 0.08 });
    },
    untap() {
      tone({ type: 'triangle', from: 700, to: 460, dur: 0.07, vol: 0.2 });
    },
    success(chicks = 1) {
      // crack + pop
      noise({ dur: 0.09, vol: 0.35, freq: 1800, q: 0.6 });
      noise({ at: 0.03, dur: 0.14, vol: 0.18, freq: 4200, q: 1.2 });
      tone({ type: 'square', from: 180, to: 90, dur: 0.08, vol: 0.08 });
      // bright rising arpeggio
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone({ type: 'triangle', from: f, at: 0.05 + i * 0.055, dur: 0.16, vol: 0.2 }));
      // chick peeps
      const peeps = Math.min(4, Math.max(1, chicks));
      for (let i = 0; i < peeps; i++) chirp(0.28 + i * 0.09, 2100 + i * 180, 0.1);
    },
    fail() {
      // cartoon "bwomp"
      const o = tone({ type: 'sawtooth', from: 320, to: 150, dur: 0.38, vol: 0.13, curve: 'lin' });
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = 14;
      lg.gain.value = 18;
      lfo.connect(lg).connect(o.frequency);
      lfo.start();
      lfo.stop(ctx.currentTime + 0.42);
      tone({ type: 'triangle', from: 240, to: 110, dur: 0.38, vol: 0.18, curve: 'lin' });
    },
    soft() {
      tone({ type: 'sine', from: 330, to: 260, dur: 0.12, vol: 0.18 });
    },
    peep() {
      chirp(0, 2400 + Math.random() * 500, 0.05);
    },
    clear() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        tone({ type: 'triangle', from: f, at: i * 0.12, dur: 0.22, vol: 0.22 });
        tone({ type: 'square', from: f / 2, at: i * 0.12, dur: 0.18, vol: 0.04 });
      });
      // final chord
      [1046.5, 1318.5, 1568].forEach((f) => tone({ type: 'triangle', from: f, at: 0.52, dur: 0.9, vol: 0.14, attack: 0.02 }));
      [523.25, 659.25].forEach((f) => tone({ type: 'sine', from: f, at: 0.52, dur: 1.0, vol: 0.12, attack: 0.02 }));
      noise({ at: 0.52, dur: 0.5, vol: 0.06, freq: 7000, q: 0.5, type: 'highpass' });
      for (let i = 0; i < 5; i++) chirp(0.7 + i * 0.11, 2000 + i * 220, 0.08);
    },
  };

  return {
    /** Must be called from a user gesture (tap on "MAIN"). */
    unlock() {
      unlocked = true;
      const c = ensureContext();
      if (c && c.state === 'suspended') c.resume().catch(() => {});
      loadBgm();
      syncBgm();
    },
    play(name, arg) {
      if (!settings.sfx || !unlocked || suspended) return;
      const c = ensureContext();
      if (!c) return;
      if (c.state === 'suspended') c.resume().catch(() => {});
      try { sounds[name]?.(arg); } catch (e) { /* never break gameplay for audio */ }
    },
    apply(next) {
      settings = { ...settings, ...next };
      if (sfxGain) sfxGain.gain.value = settings.sfxVolume;
      syncBgm();
    },
    /** App hidden / visible. */
    setSuspended(v) {
      suspended = v;
      if (ctx) (v ? ctx.suspend() : ctx.resume()).catch?.(() => {});
      syncBgm();
    },
    getBgmElement: () => bgm,
  };
}
