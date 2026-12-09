// Mouse wheel handling, as xterm.js would do it but without its row-height
// measurement (which drops wheel events when it measured 0).

// one report (or 3 lines) per wheel notch; small touchpad deltas add up
export const WHEEL_STEP_PX = 50;
const LINE_PX = 20;
const PAGE_PX = 400;

// px: the accumulated distance (carry over `remainder`); 0 steps until a notch is reached
export const wheelStep = (remainder: number, deltaY: number, deltaMode: number): { step: -1 | 0 | 1; remainder: number } => {
  const px = deltaMode === 1 ? deltaY * LINE_PX : deltaMode === 2 ? deltaY * PAGE_PX : deltaY;
  const total = Math.abs(px) >= WHEEL_STEP_PX ? px : remainder + px;
  if (Math.abs(total) < WHEEL_STEP_PX) return { step: 0, remainder: total };
  return { step: total < 0 ? -1 : 1, remainder: 0 };
};

export interface WheelReport {
  up: boolean;
  col: number; // 1-based cell
  row: number;
  x: number; // 0-based pixel (as xterm.js reports it), for SGR_PIXELS
  y: number;
  shift: boolean;
  alt: boolean;
  ctrl: boolean;
}

// xterm.js's coreMouseService.activeEncoding values (DECSET 1006 / 1016, else DEFAULT)
export type MouseEncoding = 'DEFAULT' | 'SGR' | 'SGR_PIXELS';
export const isMouseEncoding = (v: unknown): v is MouseEncoding => v === 'DEFAULT' || v === 'SGR' || v === 'SGR_PIXELS';

// binary: DEFAULT (X10) reports are raw bytes and go through the onBinary path
export const encodeWheel = (encoding: MouseEncoding, r: WheelReport): { data: string; binary: boolean } | null => {
  const button = (r.up ? 64 : 65) + (r.shift ? 4 : 0) + (r.alt ? 8 : 0) + (r.ctrl ? 16 : 0);
  if (encoding === 'SGR') return { data: `\x1b[<${button};${r.col};${r.row}M`, binary: false };
  if (encoding === 'SGR_PIXELS') return { data: `\x1b[<${button};${r.x};${r.y}M`, binary: false };
  // X10 can't address cells past 223, xterm drops those reports too
  const bytes = [button + 32, r.col + 32, r.row + 32];
  if (bytes.some((b) => b > 255)) return null;
  return { data: '\x1b[M' + String.fromCharCode(...bytes), binary: true };
};

// alternate screen without mouse tracking: arrow keys, like xterm's alternateScroll
export const wheelArrows = (up: boolean, applicationCursor: boolean, lines = 3): string =>
  ((applicationCursor ? '\x1bO' : '\x1b[') + (up ? 'A' : 'B')).repeat(lines);

// 1-based cell under a point inside a box of cols x rows cells, clamped to the grid
export const cellAt = (offset: number, size: number, cells: number): number =>
  Math.min(cells, Math.max(1, Math.floor(offset / (size / cells)) + 1));

// 0-based pixel inside the box, clamped like xterm.js does for SGR_PIXELS reports
export const pixelAt = (offset: number, size: number): number =>
  Math.min(Math.max(0, Math.floor(offset)), Math.max(0, Math.floor(size) - 1));
