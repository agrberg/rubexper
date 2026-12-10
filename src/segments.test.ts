import { describe, expect, it } from 'vitest';
import { highlightSegments } from './segments.ts';
import type { GroupResult } from './match.ts';

const group = (start: number, end: number): GroupResult => ({ label: 'g', value: 'v', span: [start, end] });
const nil: GroupResult = { label: 'g', value: null, span: null };
const match = (start: number, end: number, groups: GroupResult[]) => ({ matched: true as const, start, end, groups });

describe('highlightSegments', () => {
  it('marks only the match when there are no groups', () => {
    expect(highlightSegments('say hi now', match(4, 6, []))).toEqual([
      { text: 'say ', group: null, inMatch: false },
      { text: 'hi', group: null, inMatch: true },
      { text: ' now', group: null, inMatch: false },
    ]);
  });

  it('colors a group inside the match and leaves the rest of the match plain', () => {
    expect(highlightSegments('now with', match(0, 8, [group(4, 8)]))).toEqual([
      { text: 'now ', group: null, inMatch: true },
      { text: 'with', group: 0, inMatch: true },
    ]);
  });

  it('lets the inner group win where groups nest', () => {
    expect(highlightSegments('12-34', match(0, 5, [group(0, 5), group(0, 2)]))).toEqual([
      { text: '12', group: 1, inMatch: true },
      { text: '-34', group: 0, inMatch: true },
    ]);
  });

  it('colors the part of a group that lies outside the match', () => {
    expect(highlightSegments('abc', match(0, 1, [group(0, 3)]))).toEqual([
      { text: 'a', group: 0, inMatch: true },
      { text: 'bc', group: 0, inMatch: false },
    ]);
  });

  it('skips a group that did not take part and a group that matched nothing', () => {
    expect(highlightSegments('b', match(0, 1, [nil, group(0, 0)]))).toEqual([
      { text: 'b', group: null, inMatch: true },
    ]);
  });

  it('keeps an empty match as one empty segment at its position', () => {
    expect(highlightSegments('abc', match(1, 1, []))).toEqual([
      { text: 'a', group: null, inMatch: false },
      { text: '', group: null, inMatch: true },
      { text: 'bc', group: null, inMatch: false },
    ]);
  });
});
