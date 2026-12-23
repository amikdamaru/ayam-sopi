import { TIMER_MS } from '../config.js';

/**
 * Deadline-based countdown. The remaining time is always derived from a monotonic
 * clock (performance.now), never from decrementing a counter, so it cannot drift.
 */
export function createTimer({
  duration = TIMER_MS,
  now = () => performance.now(),
  schedule = (fn, ms) => setTimeout(fn, ms),
  cancel = (h) => clearTimeout(h),
  onExpire = () => {},
} = {}) {
  let deadline = null; // running when not null
  let frozen = duration; // value shown while not running
  let handle = null;
  let expireCb = onExpire;

  const disarm = () => { if (handle != null) cancel(handle); handle = null; };
  const arm = () => {
    disarm();
    handle = schedule(check, Math.max(0, deadline - now()));
  };
  function check() {
    handle = null;
    if (deadline == null) return;
    if (deadline - now() <= 0) {
      deadline = null;
      frozen = 0;
      expireCb();
    } else arm();
  }

  return {
    duration,
    /** (Re)start from a full bar, or from `ms`. */
    restart(ms = duration) { deadline = now() + ms; arm(); },
    /** Freeze the countdown (e.g. app in background). */
    pause() { if (deadline != null) { frozen = Math.max(0, deadline - now()); deadline = null; disarm(); } },
    /** Full bar, not running (e.g. waiting for the player's first tap). */
    reset(ms = duration) { deadline = null; frozen = ms; disarm(); },
    stop() { if (deadline != null) frozen = Math.max(0, deadline - now()); deadline = null; disarm(); },
    getRemaining() { return deadline != null ? Math.max(0, deadline - now()) : frozen; },
    isRunning() { return deadline != null; },
    /** Lets callers detect expiry synchronously (e.g. a submit racing the deadline). */
    checkNow() { if (deadline != null && deadline - now() <= 0) { disarm(); check(); return true; } return false; },
    setOnExpire(fn) { expireCb = fn; },
  };
}
