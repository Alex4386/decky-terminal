// type-only: node --test can't resolve the extensionless runtime import
import type { Config, ExtraKeysLayout } from './config';

type LayoutConfig = Pick<Config, 'extra_keys' | 'handheld_mode' | 'extra_keys_position' | 'extra_keys_layout'>;

// Fullscreen hides the extra keys unless handheld mode keeps room for them.
export const extraKeysShown = (config: LayoutConfig, fullScreen: boolean): boolean =>
  config.extra_keys && (!fullScreen || config.handheld_mode);

// Height of the bottom extra keys: one row, or two for the grid's inverted-T arrows.
export const extraKeysHeightEm = (layout: ExtraKeysLayout): number => layout === 'grid' ? 6 : 3;

// Steam's on-screen keyboard: five 47px rows plus its border, from the bottom of the screen.
export const OSK_HEIGHT_PX = 47 * 5 + 3;

// Page height kept free below the top of the terminal, as a CSS length.
export const pagePadding = (config: LayoutConfig, fullScreen: boolean): string => {
  // header, or the "Exit fullscreen" button
  const amount = fullScreen ? 7 : 11;
  const bottomKeys = extraKeysShown(config, fullScreen) && config.extra_keys_position === 'bottom';
  const keys = bottomKeys ? extraKeysHeightEm(config.extra_keys_layout) : 0;
  // handheld: bottom keys go above the keyboard area, which also covers the footer (2.5em)
  if (config.handheld_mode) return `calc(${amount - 2.5 + keys}em + ${OSK_HEIGHT_PX}px)`;
  return `${amount + keys}em`;
};

// Turn FitAddon's proposed size into the size we resize xterm to.
// FitAddon measures the terminal div, so side extra keys already shrink the columns
// and bottom keys are subtracted by the page padding.
export const terminalSize = (
  proposed: { cols: number; rows: number },
  fontSize: number,
  fullScreen: boolean,
): { cols: number; rows: number } => {
  const colOffset = Math.ceil(30 / fontSize);
  const cols = fullScreen ? proposed.cols - colOffset : proposed.cols + colOffset;
  const rows = fullScreen ? proposed.rows - 1 : proposed.rows;
  // xterm.resize throws on non-positive sizes
  return { cols: Math.max(2, cols), rows: Math.max(1, rows) };
};
