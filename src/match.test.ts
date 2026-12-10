import { beforeAll, describe, expect, it } from 'vitest';
import { load, type Onigmo } from 'ruby-onigmo-wasm';
import { compilePattern, matchRow, N_FLAG_MESSAGE } from './match.ts';

let oni: Onigmo;
beforeAll(async () => {
  oni = await load();
});

function run(source: string, flags: string, text: string) {
  const compiled = compilePattern(oni, source, flags);
  if ('error' in compiled) throw new Error(compiled.error);
  return matchRow(compiled.regex, text);
}

describe('compilePattern', () => {
  it('returns Ruby’s own message for a pattern Ruby rejects', () => {
    expect(compilePattern(oni, '(', '')).toEqual({ error: 'end pattern with unmatched parenthesis: /(/' });
  });

  it('refuses the n flag with a fixed message', () => {
    expect(compilePattern(oni, 'a', 'n')).toEqual({ error: N_FLAG_MESSAGE });
    expect(compilePattern(oni, 'a', 'in')).toEqual({ error: N_FLAG_MESSAGE });
  });

  it('accepts the u flag, which the engine always has', () => {
    expect('regex' in compilePattern(oni, 'a', 'u')).toBe(true);
  });

  it('accepts a pattern that rubexper’s parser does not need to understand', () => {
    expect('regex' in compilePattern(oni, '(?~abc)', '')).toBe(true);
  });
});

describe('matchRow', () => {
  it('reports no match', () => {
    expect(run('\\d+', '', 'abc')).toEqual({ matched: false });
  });

  it('reports the first match only, as UTF-16 offsets', () => {
    expect(run('\\d+', '', 'a12b345')).toEqual({ matched: true, start: 1, end: 3, groups: [] });
  });

  it('counts an emoji as two UTF-16 units', () => {
    expect(run('b', '', '\u{1F600}b')).toEqual({ matched: true, start: 2, end: 3, groups: [] });
  });

  it('labels numbered groups by number and shows nil as null', () => {
    expect(run('(a)(b)?', '', 'ac')).toEqual({
      matched: true,
      start: 0,
      end: 1,
      groups: [
        { label: '1', value: 'a', span: [0, 1] },
        { label: '2', value: null, span: null },
      ],
    });
  });

  it('labels named groups by name, and plain parentheses do not capture next to them', () => {
    expect(run('(?<y>\\d{4})-(\\d\\d)', '', '2024-01')).toEqual({
      matched: true,
      start: 0,
      end: 7,
      groups: [{ label: 'y', value: '2024', span: [0, 4] }],
    });
  });

  it('adds the group number to a name that more than one group uses', () => {
    expect(run('(?<x>a)|(?<x>b)', '', 'b')).toMatchObject({
      groups: [
        { label: 'x #1', value: null, span: null },
        { label: 'x #2', value: 'b', span: [0, 1] },
      ],
    });
    expect(run('(?<x>a)(?<y>b)', '', 'ab')).toMatchObject({
      groups: [{ label: 'x' }, { label: 'y' }],
    });
  });

  it('numbers a repeated name by group, not by how often the name came before', () => {
    expect(run('(?<y>a)(?<x>b)(?<x>c)', '', 'abc')).toMatchObject({
      groups: [{ label: 'y' }, { label: 'x #2' }, { label: 'x #3' }],
    });
  });

  it('reports a group that reaches past the match, as a lookahead capture does', () => {
    expect(run('(?=(?<peek>\\w+))\\w', '', 'abc')).toEqual({
      matched: true,
      start: 0,
      end: 1,
      groups: [{ label: 'peek', value: 'abc', span: [0, 3] }],
    });
  });

  it('shows an empty match as a zero-width span', () => {
    expect(run('x*', '', 'abc')).toEqual({ matched: true, start: 0, end: 0, groups: [] });
  });

  it('treats a line break inside one row as part of one string', () => {
    expect(run('^b$', '', 'a\nb\nc')).toMatchObject({ matched: true, start: 2, end: 3 });
    expect(run('\\Ab\\z', '', 'a\nb\nc')).toEqual({ matched: false });
  });

  it('gives Ruby results where JavaScript differs', () => {
    expect(run('a++a', '', 'aaa')).toEqual({ matched: false });
    expect(run('\\h+', '', 'xx1fz')).toMatchObject({ start: 2, end: 4 });
    expect(run('(?~bc)', '', 'abcd')).toMatchObject({ matched: true, start: 0, end: 2 });
    expect(run('foo\\Kbar', '', 'foobar')).toMatchObject({ start: 3, end: 6 });
  });

  it('honors the i, m, and x flags', () => {
    expect(run('A', 'i', 'a')).toMatchObject({ matched: true });
    expect(run('a.b', 'm', 'a\nb')).toMatchObject({ matched: true });
    expect(run('a b', 'x', 'ab')).toMatchObject({ matched: true });
    expect(run('a.b', '', 'a\nb')).toEqual({ matched: false });
  });
});
