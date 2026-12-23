import { BABY_IMAGES, PRIMARY_TOTAL } from '../config.js';

export default function ChickProgress({ collected }) {
  const pct = (collected / PRIMARY_TOTAL) * 100;
  return (
    <div className="card chick-progress">
      <img className="cp-icon" src={BABY_IMAGES.idle} alt="" draggable={false} />
      <div className="cp-body">
        <div className="cp-head">
          <span>Anak Ayam</span>
          <span className="cp-count">{collected}/{PRIMARY_TOTAL}</span>
        </div>
        <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={PRIMARY_TOTAL} aria-valuenow={collected}>
          <div className="bar-fill yellow" style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
      </div>
    </div>
  );
}
