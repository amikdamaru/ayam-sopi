import { forwardRef, useImperativeHandle, useRef } from 'react';
import { MOTHER_IMAGES, BABY_IMAGES } from '../config.js';
import { SLOTS, CHICK_W } from '../game/yardLayout.js';
import { Leaf } from './Icons.jsx';

/** Mother hen + collected chicks. Exposes slot positions for the flying chicks. */
const Yard = forwardRef(function Yard({ chicks, expression, exprKey }, ref) {
  const stageRef = useRef(null);
  useImperativeHandle(ref, () => ({
    slotTarget(slot) {
      const r = stageRef.current?.getBoundingClientRect();
      const s = SLOTS[Math.min(slot, SLOTS.length - 1)];
      if (!r) return { x: innerWidth / 2, y: 120, w: 40 };
      const w = (CHICK_W / 100) * r.width;
      const h = w * (216 / 256);
      return { x: r.left + (s.x / 100) * r.width, y: r.top + (s.y / 100) * r.height - h / 2, w };
    },
  }));

  return (
    <section className="yard" aria-label={`${chicks} anak ayam terkumpul`}>
      <div className="yard-stage" ref={stageRef}>
        <div className="yard-cloud" />
        <Leaf className="yard-leaf left" />
        <Leaf className="yard-leaf right" flip />
        <div className={`mother expr-${expression}`} key={exprKey}>
          {Object.entries(MOTHER_IMAGES).map(([k, src]) => (
            <img key={k} src={src} alt={k === expression ? `Induk ayam ${k}` : ''} draggable={false}
              className={k === expression ? 'on' : ''} />
          ))}
        </div>
        {SLOTS.slice(0, chicks).map((s, i) => (
          <img
            key={i}
            className="chick"
            src={BABY_IMAGES.idle}
            alt=""
            draggable={false}
            style={{ left: `${s.x}%`, top: `${s.y}%`, width: `${CHICK_W}%`, zIndex: s.z, rotate: `${s.r}deg`, animationDelay: `0s, ${(i * 0.37) % 2.6}s` }}
          />
        ))}
      </div>
    </section>
  );
});
export default Yard;
