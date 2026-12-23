const S = { strokeLinejoin: 'round', strokeLinecap: 'round' };

export const CrownIcon = (p) => (
  <svg viewBox="0 0 48 40" aria-hidden="true" {...p}>
    <path d="M5 12 L14 22 L24 6 L34 22 L43 12 L40 33 H8 Z" fill="#FFC93C" stroke="#7A3A12" strokeWidth="3.2" {...S} />
    <path d="M9 28 H39" stroke="#E9A21F" strokeWidth="3" {...S} />
    <circle cx="5" cy="11" r="3" fill="#FFC93C" stroke="#7A3A12" strokeWidth="2.4" />
    <circle cx="24" cy="5" r="3" fill="#FFC93C" stroke="#7A3A12" strokeWidth="2.4" />
    <circle cx="43" cy="11" r="3" fill="#FFC93C" stroke="#7A3A12" strokeWidth="2.4" />
  </svg>
);

export const BookIcon = (p) => (
  <svg viewBox="0 0 48 40" aria-hidden="true" {...p}>
    <path d="M24 9 C18 5 10 5 4 7 V34 C10 32 18 32 24 36 C30 32 38 32 44 34 V7 C38 5 30 5 24 9 Z" fill="#FFB53C" stroke="#7A3A12" strokeWidth="3" {...S} />
    <path d="M24 9 V36" stroke="#7A3A12" strokeWidth="3" {...S} />
    <path d="M8 11 C12 10 17 10 20 12 M8 17 C12 16 17 16 20 18 M28 12 C31 10 36 10 40 11 M28 18 C31 16 36 16 40 17" stroke="#E08A1E" strokeWidth="2.2" fill="none" {...S} />
  </svg>
);

export const StopwatchIcon = (p) => (
  <svg viewBox="0 0 40 44" aria-hidden="true" {...p}>
    <circle cx="20" cy="25" r="15" fill="#FFF7EC" stroke="#6B2F12" strokeWidth="3.4" />
    <path d="M16 5 H24 M20 5 V10 M32 12 L35 9" stroke="#6B2F12" strokeWidth="3.4" fill="none" {...S} />
    <path d="M20 25 V16 M20 25 L26 29" stroke="#6B2F12" strokeWidth="3.2" fill="none" {...S} />
  </svg>
);

export const ArrowIcon = (p) => (
  <svg viewBox="0 0 40 40" aria-hidden="true" {...p}>
    <path d="M13 8 L29 20 L13 32" fill="none" stroke="#163C86" strokeWidth="7" {...S} />
  </svg>
);

export const GearIcon = (p) => (
  <svg viewBox="0 0 40 40" aria-hidden="true" {...p}>
    <path d="M20 4l3 4 5-1 1 5 5 2-2 5 2 5-5 2-1 5-5-1-3 4-3-4-5 1-1-5-5-2 2-5-2-5 5-2 1-5 5 1z" fill="#FFE2B8" stroke="#6B2F12" strokeWidth="2.8" {...S} />
    <circle cx="20" cy="20" r="5.5" fill="#FFF7EC" stroke="#6B2F12" strokeWidth="2.8" />
  </svg>
);

export const Leaf = ({ flip, ...p }) => (
  <svg viewBox="0 0 60 40" aria-hidden="true" style={flip ? { transform: 'scaleX(-1)' } : undefined} {...p}>
    <path d="M58 30 C44 30 24 26 6 10" stroke="#5E9A2F" strokeWidth="3" fill="none" {...S} />
    <path d="M40 27 C34 14 40 6 48 4 C50 14 48 22 40 27 Z" fill="#8CC65A" stroke="#5E9A2F" strokeWidth="2" />
    <path d="M26 22 C18 12 22 3 30 0 C34 10 32 18 26 22 Z" fill="#8CC65A" stroke="#5E9A2F" strokeWidth="2" />
    <path d="M30 28 C20 34 10 32 4 26 C14 20 24 22 30 28 Z" fill="#A5D46F" stroke="#5E9A2F" strokeWidth="2" />
    <path d="M14 15 C6 18 0 14 0 8 C8 6 12 10 14 15 Z" fill="#A5D46F" stroke="#5E9A2F" strokeWidth="2" />
  </svg>
);

export const SpeakerIcon = ({ on, ...p }) => (
  <svg viewBox="0 0 40 40" aria-hidden="true" {...p}>
    <path d="M6 15 H13 L22 7 V33 L13 25 H6 Z" fill="#FFE2B8" stroke="#6B2F12" strokeWidth="2.8" {...S} />
    {on ? (
      <path d="M27 14 C30 17 30 23 27 26 M31 10 C36 15 36 25 31 30" fill="none" stroke="#6B2F12" strokeWidth="2.8" {...S} />
    ) : (
      <path d="M27 15 L35 25 M35 15 L27 25" fill="none" stroke="#C0392B" strokeWidth="3" {...S} />
    )}
  </svg>
);
