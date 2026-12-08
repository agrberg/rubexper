import { pixelPath } from './pixel.ts';

const WIDTH = 6;
const HEIGHT = 11;

// Rows 0-1 hold ascenders, rows 2-8 the x-height, rows 9-10 descenders.
// Counters are two units wide so they stay open after the strokes are thickened.
// prettier-ignore
export const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  r: [
    '......',
    '......',
    '#.###.',
    '##...#',
    '#.....',
    '#.....',
    '#.....',
    '#.....',
    '#.....',
    '......',
    '......',
  ],
  u: [
    '......',
    '......',
    '#....#',
    '#....#',
    '#....#',
    '#....#',
    '#....#',
    '#...##',
    '.####.',
    '......',
    '......',
  ],
  b: [
    '#.....',
    '#.....',
    '#####.',
    '#....#',
    '#....#',
    '#....#',
    '#....#',
    '#....#',
    '#####.',
    '......',
    '......',
  ],
  e: [
    '......',
    '......',
    '.####.',
    '#....#',
    '#....#',
    '######',
    '#.....',
    '#.....',
    '.####.',
    '......',
    '......',
  ],
  x: [
    '......',
    '......',
    '#....#',
    '#....#',
    '.#..#.',
    '..##..',
    '.#..#.',
    '#....#',
    '#....#',
    '......',
    '......',
  ],
  p: [
    '......',
    '......',
    '#####.',
    '#....#',
    '#....#',
    '#....#',
    '#....#',
    '#....#',
    '#####.',
    '#.....',
    '#.....',
  ],
};

// Each glyph is drawn four times, shifted by up to one unit right and down, so every stroke is two units thick.
const THICKEN = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
] as const;
const ADVANCE = WIDTH + 2;

export function renderWordmark(text: string): string {
  const path = [...text]
    .map((letter, index) => {
      const glyph = GLYPHS[letter];
      if (!glyph) throw new Error(`No pixel glyph for "${letter}"`);
      return THICKEN.map(([dx, dy]) => pixelPath(glyph, index * ADVANCE + dx, dy)).join('');
    })
    .join('');
  const width = text.length * ADVANCE - 1;
  return `<svg class="wordmark" viewBox="0 0 ${width} ${HEIGHT + 1}" role="img" aria-label="${text}" shape-rendering="crispEdges"><path class="edge" d="${path}"/><path class="ink" d="${path}"/></svg>`;
}
