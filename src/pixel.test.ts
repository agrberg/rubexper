import { describe, expect, it } from 'vitest';
import { pixelPath } from './pixel.ts';

describe('pixelPath', () => {
  it('draws one unit square for each # cell', () => {
    expect(pixelPath(['#.', '.#'])).toBe('M0 0h1v1h-1zM1 1h1v1h-1z');
  });

  it('moves the bitmap by the given offset', () => {
    expect(pixelPath(['#'], 3, 2)).toBe('M3 2h1v1h-1z');
  });

  it('draws nothing for an empty bitmap', () => {
    expect(pixelPath(['...', '...'])).toBe('');
  });
});
