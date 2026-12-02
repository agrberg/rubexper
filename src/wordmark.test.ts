import { describe, expect, it } from 'vitest';
import { pixelPath } from './pixel.ts';
import { GLYPHS, renderWordmark } from './wordmark.ts';

describe('GLYPHS', () => {
  it.each(Object.entries(GLYPHS))('%s is a 6 by 11 bitmap of # and .', (_letter, rows) => {
    expect(rows).toHaveLength(11);
    for (const row of rows) expect(row).toMatch(/^[#.]{6}$/);
  });
});

describe('renderWordmark', () => {
  it('is an accessible image of the text', () => {
    const svg = renderWordmark('rubexper');
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label="rubexper"');
  });

  it('is 8 columns per letter (6 glyph, 1 for the thicker stroke, 1 gap) and 12 rows tall', () => {
    expect(renderWordmark('rubexper')).toContain('viewBox="0 0 63 12"');
  });

  it('draws each glyph at its place and again one unit right and down for a thicker stroke', () => {
    const ink = /class="ink" d="([^"]*)"/.exec(renderWordmark('rubexper'))![1]!;
    expect(ink).toContain(pixelPath(GLYPHS.r!, 0, 0));
    expect(ink).toContain(pixelPath(GLYPHS.r!, 1, 1));
    expect(ink).toContain(pixelPath(GLYPHS.p!, 8 * 5, 0));
  });

  it('outlines exactly what it inks', () => {
    const svg = renderWordmark('rubexper');
    expect(/class="edge" d="([^"]*)"/.exec(svg)![1]).toBe(/class="ink" d="([^"]*)"/.exec(svg)![1]);
  });

  it('throws for a letter without a glyph', () => {
    expect(() => renderWordmark('Q')).toThrow('No pixel glyph for "Q"');
  });
});
