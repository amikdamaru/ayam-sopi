import { useEffect, useRef } from 'react';
import { StopwatchIcon } from './Icons.jsx';

/**
 * Reads the deadline-based timer every animation frame and paints the bar directly
 * (no React re-render per frame, so re-renders can never touch the timer).
 */
export default function TimerBar({ timer, waiting }) {
  const fill = useRef(null);
  const wrap = useRef(null);
  useEffect(() => {
    let raf;
    let lastLow = null;
    const loop = () => {
      const rem = timer.getRemaining();
      const f = Math.max(0, Math.min(1, rem / timer.duration));
      if (fill.current) fill.current.style.transform = `scaleX(${f})`;
      const low = rem < Math.min(3000, timer.duration * 0.3); // red warning near the end
      if (low !== lastLow && wrap.current) { wrap.current.classList.toggle('low', low); lastLow = low; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [timer]);
  return (
    <div className={`timer ${waiting ? 'waiting' : ''}`} ref={wrap} title={waiting ? 'Timer mulai saat huruf pertama diketuk' : undefined}>
      <StopwatchIcon className="timer-icon" />
      <div className="bar timer-track" aria-label="Sisa waktu">
        <div className="bar-fill timer-fill" ref={fill} />
      </div>
    </div>
  );
}
