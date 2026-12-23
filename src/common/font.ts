// Used when config.font_family is empty; avoids proportional or mismeasured fonts on the Deck.
export const DEFAULT_FONT_FAMILY = 'Hack, DejaVu Sans Mono, Noto Sans Mono';

// Quote font names (e.g. "FantasqueSansM Nerd Font") so they are valid CSS,
// and always fall back to a monospace font instead of a proportional one (#9).
export const buildFontFamily = (input: string): string => {
  const families = input
    .split(',')
    .map((name) => name.trim().replace(/^(["'])(.*)\1$/, '$2').trim())
    .filter((name) => name.length > 0);

  if (!families.includes('monospace')) {
    families.push('monospace');
  }

  return families
    .map((name) => name === 'monospace' ? name : `"${name.replace(/"/g, '\\"')}"`)
    .join(', ');
};
