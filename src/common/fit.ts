// Turn FitAddon's proposed size into the size we resize xterm to.
// The extra-keys row is already subtracted by the page padding, except in handheld mode.
export const terminalSize = (
  proposed: { cols: number; rows: number },
  fontSize: number,
  fullScreen: boolean,
  config: { extra_keys: boolean; handheld_mode: boolean },
): { cols: number; rows: number } => {
  const colOffset = Math.ceil(30 / fontSize);
  const cols = fullScreen ? proposed.cols - colOffset : proposed.cols + colOffset;
  let rows = fullScreen ? proposed.rows - 1 : proposed.rows;
  if (config.extra_keys && config.handheld_mode) rows -= 3;
  // xterm.resize throws on non-positive sizes
  return { cols: Math.max(2, cols), rows: Math.max(1, rows) };
};
