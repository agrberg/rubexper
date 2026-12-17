import { describe, expect, it } from 'vitest';
import { CONSTRUCTS, JOKE, ORIGINS_HTML } from './docs-content.ts';
import { parse } from './parser/parser.ts';
import { renderSvg } from './render/svg.ts';
import { decodeHash, encodeHash } from './url.ts';

const CASES = CONSTRUCTS.map((construct) => [construct.title, construct] as const);

describe('CONSTRUCTS', () => {
  it('has a construct for each documented family', () => {
    expect(CONSTRUCTS.length).toBeGreaterThanOrEqual(15);
  });

  it.each(CASES)('%s parses', (_title, { source, flags }) => {
    expect(() => parse(source, flags)).not.toThrow();
  });

  it.each(CASES)('%s survives the URL hash', (_title, { source, flags }) => {
    expect(decodeHash(encodeHash({ source, flags }))).toEqual({ source, flags });
  });

  it.each(CASES)('%s draws no box with a bare source text for a tooltip', (_title, { source, flags }) => {
    const titles = [...renderSvg(parse(source, flags), flags).matchAll(/<title>([^<]*)<\/title>/g)].map(
      (match) => match[1]!,
    );
    expect(titles.length).toBeGreaterThan(0);
    for (const title of titles) expect(title).toMatch(/^[a-z0-9“]/i);
  });

  it('explains the (?u) option, with a diagram whose tooltip shows what it changes', () => {
    const entry = CONSTRUCTS.find((construct) => construct.title === 'ASCII and Unicode classes')!;
    expect(entry.text).toContain('(?u)');
    expect(entry.text).toContain('ASCII');
    const svg = renderSvg(parse(entry.source, entry.flags), entry.flags);
    expect(svg).toContain('any Unicode word character while (?u) is on');
  });

  it('uses a unique title and some text for each construct', () => {
    expect(new Set(CONSTRUCTS.map((construct) => construct.title)).size).toBe(CONSTRUCTS.length);
    for (const construct of CONSTRUCTS) expect(construct.text.trim()).not.toBe('');
  });
});

describe('JOKE', () => {
  it('draws a thousand word characters', () => {
    expect(JOKE.source).toBe('\\w{1000}');
    expect(renderSvg(parse(JOKE.source, JOKE.flags), JOKE.flags)).toContain('1000 times');
  });

  it('stays out of the construct list', () => {
    expect(CONSTRUCTS).not.toContain(JOKE);
  });
});

describe('ORIGINS_HTML', () => {
  it('links Onigmo, Oniguruma, and the name sources', () => {
    for (const url of [
      'https://github.com/k-takata/onigmo',
      'https://github.com/kkos/oniguruma',
      'https://jisho.org/search/',
      'https://ja.wikipedia.org/wiki/',
      'https://en.wikipedia.org/wiki/Nine-headed_Bird',
    ]) {
      expect(ORIGINS_HTML).toContain(url);
    }
  });

  it('gives the name in kanji and kana', () => {
    expect(ORIGINS_HTML).toContain('鬼車');
    expect(ORIGINS_HTML).toContain('きしゃ');
  });

  it('does not claim the bird is the Chinese phoenix', () => {
    expect(ORIGINS_HTML).not.toMatch(/is the Chinese phoenix/);
  });
});
