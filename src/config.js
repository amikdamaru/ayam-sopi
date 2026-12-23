export const GRID_COLS = 6;
export const GRID_ROWS = 6;
export const GRID_SIZE = GRID_COLS * GRID_ROWS; // 36
export const PRIMARY_TOTAL = GRID_SIZE; // 36 primary tiles = 36 chicks
export const TIMER_MS = 12000;
export const MIN_WORD_LENGTH = 3;
export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const base = import.meta.env?.BASE_URL ?? './';
export const asset = (p) => `${base}${p}`;

export const DICTIONARY_URL = asset('dict/kbbi.txt');
export const BGM_URL = asset('audio/audio.mp3');

export const tileImage = (kind, letter) => asset(`assets/tiles/${kind}/${letter}.png`);
export const MOTHER_IMAGES = {
  idle: asset('assets/chicken/mother/idle.png'),
  success: asset('assets/chicken/mother/success.png'),
  angry: asset('assets/chicken/mother/angry.png'),
};
export const BABY_IMAGES = {
  flapping: asset('assets/chicken/baby/flapping.png'),
  idle: asset('assets/chicken/baby/idle.png'),
};
export const STAGE_CLEAR_IMAGE = asset('assets/ui/stage-clear.png');

export function allImageUrls() {
  const urls = [];
  for (const kind of ['primary', 'secondary']) for (const l of LETTERS) urls.push(tileImage(kind, l));
  urls.push(...Object.values(MOTHER_IMAGES), ...Object.values(BABY_IMAGES), STAGE_CLEAR_IMAGE);
  return urls;
}
