import { describe, expect, it } from 'vitest';
import { CAPTURE_COLORS, captureIndex } from './palette.ts';

describe('captureIndex', () => {
  it('uses one color per group, then starts over', () => {
    const size = CAPTURE_COLORS.length;
    expect([0, 1, size - 1].map(captureIndex)).toEqual([0, 1, size - 1]);
    expect([size, size + 1, 2 * size].map(captureIndex)).toEqual([0, 1, 0]);
  });

  it('gives neighboring groups different colors', () => {
    for (let group = 0; group < 2 * CAPTURE_COLORS.length; group++) {
      expect(CAPTURE_COLORS[captureIndex(group)]!.stroke).not.toBe(CAPTURE_COLORS[captureIndex(group + 1)]!.stroke);
    }
  });
});
