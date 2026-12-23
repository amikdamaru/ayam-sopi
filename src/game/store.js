import { GRID_SIZE, PRIMARY_TOTAL, TIMER_MS } from '../config.js';
import { createRoundTiles, replaceWithSecondary } from './board.js';
import { normalizeWord, validateSubmission } from './words.js';
import { defaultProfile, DEFAULT_AUDIO } from '../services/storage.js';

/**
 * The game engine. All gameplay state lives here and every action is applied
 * synchronously, so a submit is processed exactly once even under rapid taps.
 * Animations only *listen* to events; they never change progress, except
 * `chickArrived(id)`, which is idempotent per chick id.
 *
 * Round status:  playing -> finishing (all 36 primaries broken, waiting for chicks)
 *                        -> cleared   (crown +1 committed with the round in one transaction)
 *                playing -> gameover  (timer reached 0)
 */
export function createGameStore({ dictionary, storage, timer, generator, random = Math.random }) {
  let profile = defaultProfile();
  let book = new Set();
  let round = null; // persisted round snapshot
  let pending = new Map(); // chickId -> slot (animation in flight)
  let token = newToken();
  let active = false; // UI has started the game (timer allowed to run)
  let waiting = false; // new level: the countdown starts with the player's first tile tap
  let state = null; // public immutable snapshot
  const listeners = new Set();
  const eventListeners = new Set();

  timer.setOnExpire(() => timeUp());

  function newToken() { return Math.floor(random() * 1e9).toString(36); }

  function publish() {
    state = Object.freeze({
      round: round.round,
      status: round.status,
      tiles: round.tiles,
      selected: round.selected,
      usedWords: round.usedWords,
      primaryDestroyed: round.primaryDestroyed,
      chicksCollected: round.chicksCollected,
      pendingChicks: pending.size,
      waitingForTap: waiting,
      crown: profile.crown,
      bookCount: book.size,
      audio: profile.audio,
    });
    listeners.forEach((l) => l());
  }
  const emit = (e) => eventListeners.forEach((l) => l(e));
  const snapshotRound = () => ({ ...round, timerRemaining: Math.round(timer.getRemaining()), savedAt: Date.now() });
  const save = (extra = {}) => storage.commit({ round: snapshotRound(), ...extra });

  function freshRound(number) {
    const { tiles, nextSeq } = createRoundTiles({ generator, index: dictionary.index, nextSeq: 0 });
    pending = new Map();
    token = newToken();
    return {
      version: 1,
      round: number,
      status: 'playing',
      tiles,
      selected: [],
      usedWords: [],
      primaryDestroyed: 0,
      chicksCollected: 0,
      nextSeq,
      timerRemaining: TIMER_MS,
    };
  }

  function isValidRound(r) {
    return r && r.version === 1 && Array.isArray(r.tiles) && r.tiles.length === GRID_SIZE &&
      r.tiles.every((t) => t && typeof t.id === 'string' && /^[A-Z]$/.test(t.letter) && (t.kind === 'primary' || t.kind === 'secondary')) &&
      Array.isArray(r.selected) && Array.isArray(r.usedWords) &&
      Number.isInteger(r.primaryDestroyed) && r.primaryDestroyed >= 0 && r.primaryDestroyed <= PRIMARY_TOTAL &&
      ['playing', 'finishing', 'cleared', 'gameover'].includes(r.status);
  }

  function checkClear() {
    if (round.status === 'finishing' && round.primaryDestroyed === PRIMARY_TOTAL && round.chicksCollected === PRIMARY_TOTAL) {
      round = { ...round, status: 'cleared', selected: [] };
      profile = { ...profile, crown: profile.crown + 1 };
      // crown and round status are written in ONE transaction: a refresh can never award twice
      save({ profile });
      publish();
      emit({ type: 'cleared', crown: profile.crown });
      return true;
    }
    return false;
  }

  const api = {
    async init() {
      const data = await storage.loadAll();
      profile = { ...defaultProfile(), ...(data.profile ?? {}) };
      profile.audio = { ...DEFAULT_AUDIO, ...(profile.audio ?? {}) };
      book = new Set(data.book);
      const r = data.round;
      let restored = false;
      if (isValidRound(r)) {
        if (r.status === 'cleared' && r.round === profile.crown) restored = true;
        else if (r.status !== 'cleared' && r.round === profile.crown + 1) restored = true;
      }
      if (restored) {
        const ids = new Set(r.tiles.map((t) => t.id));
        round = {
          ...r,
          selected: r.selected.filter((id) => ids.has(id)),
          // chicks that were still flying when the app closed have arrived
          chicksCollected: r.primaryDestroyed,
          timerRemaining: TIMER_MS,
        };
        pending = new Map();
        token = newToken();
      } else {
        round = freshRound(profile.crown + 1);
      }
      publish();
      if (!checkClear()) save({ profile });
      return { restored };
    },

    getState: () => state,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    onEvent(fn) { eventListeners.add(fn); return () => eventListeners.delete(fn); },
    getBookWords: () => [...book].sort(),
    getTimer: () => timer,

    /** Player pressed "MAIN": the level is shown, the countdown waits for the first tap. */
    start() {
      active = true;
      if (round.status === 'playing') armRound();
      else publish();
    },
    pause() {
      active = false;
      timer.pause();
      if (round.status === 'playing') save();
    },
    /** Back from background / a panel: a running round restarts with a full bar;
     *  a level still waiting for its first tap keeps waiting. */
    resume() {
      active = true;
      if (round.status === 'playing' && !waiting) timer.restart(TIMER_MS);
    },
    isActive: () => active,

    select(id) {
      if (round.status !== 'playing' || !active) return false;
      if (round.selected.includes(id)) return false;
      if (!round.tiles.some((t) => t.id === id)) return false;
      if (waiting) { waiting = false; timer.restart(TIMER_MS); } // first tap starts the countdown
      round = { ...round, selected: [...round.selected, id] };
      save();
      publish();
      return true;
    },

    deselect(id) {
      if (round.status !== 'playing') return false;
      if (!round.selected.includes(id)) return false;
      round = { ...round, selected: round.selected.filter((s) => s !== id) };
      save();
      publish();
      return true;
    },

    submit() {
      if (round.status !== 'playing' || !active) return { ok: false, reason: 'inactive' };
      if (timer.checkNow()) return { ok: false, reason: 'timeout' };
      if (round.selected.length === 0) return { ok: false, reason: 'empty' };

      const byId = new Map(round.tiles.map((t, i) => [t.id, { t, i }]));
      const picked = round.selected.map((id) => byId.get(id)).filter(Boolean);
      const word = normalizeWord(picked.map((p) => p.t.letter).join(''));
      const primaryCount = picked.filter((p) => p.t.kind === 'primary').length;
      const result = validateSubmission({ word, primaryCount, dictionary: dictionary.set, usedWords: new Set(round.usedWords) });

      if (!result.ok) {
        const returned = round.selected;
        round = { ...round, selected: [] };
        save();
        publish();
        emit({ type: 'rejected', reason: result.reason, word, returned });
        return result;
      }

      // ---- accepted: apply everything in one step
      timer.restart(TIMER_MS); // immediately, not after animations
      const indices = picked.map((p) => p.i);
      const destroyed = picked.map((p) => ({ index: p.i, tile: p.t }));
      const before = round.primaryDestroyed;
      const chicks = [];
      for (const p of picked) {
        if (p.t.kind !== 'primary') continue;
        const slot = before + chicks.length;
        const id = `${token}:${slot}`;
        pending.set(id, slot);
        chicks.push({ id, slot, index: p.i });
      }
      const { tiles, nextSeq } = replaceWithSecondary(round.tiles, indices, {
        generator, index: dictionary.index, nextSeq: round.nextSeq, random,
      });
      const primaryDestroyed = Math.min(PRIMARY_TOTAL, before + chicks.length);
      const isNew = !book.has(word);
      if (isNew) book.add(word);
      round = {
        ...round,
        tiles,
        nextSeq,
        selected: [],
        usedWords: [...round.usedWords, word],
        primaryDestroyed,
        status: primaryDestroyed === PRIMARY_TOTAL ? 'finishing' : 'playing',
      };
      // all primaries gone: nothing left to do but wait for the chicks, so the clock stops
      if (round.status === 'finishing') timer.stop();
      save({ newWord: isNew ? { word, foundAt: Date.now(), round: round.round } : undefined });
      publish();
      const spawned = indices.map((i) => tiles[i].id);
      emit({ type: 'accepted', word, isNew, destroyed, chicks, spawned, primaryCount: chicks.length });
      return { ok: true, word, isNew, chicks: chicks.length };
    },

    /** A chick reached the mother. Idempotent per chick id; ignores stale rounds. */
    chickArrived(id) {
      if (!pending.has(id)) return false;
      pending.delete(id);
      round = { ...round, chicksCollected: Math.min(round.primaryDestroyed, round.chicksCollected + 1) };
      if (!checkClear()) { save(); publish(); }
      emit({ type: 'chick', id });
      return true;
    },

    timeUp() { return timeUp(); },

    restartRound() {
      if (round.status !== 'gameover') return false;
      round = freshRound(profile.crown + 1);
      save();
      publish();
      emit({ type: 'round-start', round: round.round });
      armRound();
      return true;
    },

    nextRound() {
      if (round.status !== 'cleared') return false;
      round = freshRound(profile.crown + 1);
      save();
      publish();
      emit({ type: 'round-start', round: round.round });
      armRound();
      return true;
    },

    setAudio(partial) {
      profile = { ...profile, audio: { ...profile.audio, ...partial } };
      storage.commit({ profile });
      publish();
    },

    async resetAll() {
      timer.stop();
      await storage.clearAll();
      profile = defaultProfile();
      book = new Set();
      round = freshRound(1);
      await storage.commit({ round: snapshotRound(), profile });
      publish();
      emit({ type: 'round-start', round: 1, reset: true });
      armRound();
    },
  };

  /** New level on screen: full bar, countdown starts at the first tile tap. */
  function armRound() {
    waiting = true;
    timer.reset(TIMER_MS);
    publish();
  }

  // test hooks (used by the unit tests to plant known letters)
  api.__setTilesForTest = (tiles) => { round = { ...round, tiles, selected: [] }; save(); publish(); };
  api.__forceRoundForTest = (patch) => { round = { ...round, ...patch }; save(); publish(); };

  function timeUp() {
    if (round.status !== 'playing') return false;
    timer.stop();
    const returned = round.selected;
    round = { ...round, status: 'gameover', selected: [] };
    save();
    publish();
    emit({ type: 'gameover', returned });
    return true;
  }

  return api;
}
