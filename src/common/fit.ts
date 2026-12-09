// type-only: node --test can't resolve the extensionless runtime import
import type { Config, ExtraKeysLayout } from './config';

type LayoutConfig = Pick<Config, 'extra_keys' | 'handheld_mode' | 'extra_keys_position' | 'extra_keys_layout'>;

// Fullscreen hides the extra keys unless handheld mode keeps room for them.
export const extraKeysShown = (config: LayoutConfig, fullScreen: boolean): boolean =>
  config.extra_keys && (!fullScreen || config.handheld_mode);

// Height of the bottom extra keys: one row, or two for the grid's inverted-T arrows.
export const extraKeysHeightEm = (layout: ExtraKeysLayout): number => layout === 'grid' ? 6 : 3;

// Page height kept free below the top of the terminal, as a CSS length.
export const pagePadding = (config: LayoutConfig, fullScreen: boolean): string => {
  // header, or the "Exit fullscreen" button
  const amount = fullScreen ? 7 : 11;
  if (config.handheld_mode) {
    // five 47px rows of the on-screen keyboard; bottom extra keys sit inside this area
    return `calc(${amount - 2.5}em + ${47 * 5 + 3}px)`;
  }
  const bottomKeys = extraKeysShown(config, fullScreen) && config.extra_keys_position === 'bottom';
  return `${amount + (bottomKeys ? extraKeysHeightEm(config.extra_keys_layout) : 0)}em`;
};

// Turn FitAddon's proposed size into the size we resize xterm to.
// FitAddon measures the terminal div, so side extra keys already shrink the columns
// and bottom keys are subtracted by the page padding, except in handheld mode.
export const terminalSize = (
  proposed: { cols: number; rows: number },
  fontSize: number,
  fullScreen: boolean,
  config: LayoutConfig,
): { cols: number; rows: number } => {
  const colOffset = Math.ceil(30 / fontSize);
  const cols = fullScreen ? proposed.cols - colOffset : proposed.cols + colOffset;
  let rows = fullScreen ? proposed.rows - 1 : proposed.rows;
  if (extraKeysShown(config, fullScreen) && config.handheld_mode && config.extra_keys_position === 'bottom') rows -= 3;
  // xterm.resize throws on non-positive sizes
  return { cols: Math.max(2, cols), rows: Math.max(1, rows) };
};
