import { describe, expect, it } from 'vitest';
import { shareLink, decodeHash, decodeLink, encodeHash, locationHash } from './url.ts';

describe('url hash', () => {
  it('round-trips a pattern that looks like a literal', () => {
    const input = { source: '/a/', flags: '' };
    expect(decodeHash(encodeHash(input))).toEqual(input);
  });

  it('round-trips flags and special characters', () => {
    const input = { source: '(?<n>a b)#\\k<n>%', flags: 'ix' };
    expect(decodeHash(encodeHash(input))).toEqual(input);
  });

  it('reads a /…/flags literal typed by hand', () => {
    expect(decodeHash('#/ab+/i')).toEqual({ source: 'ab+', flags: 'i' });
  });

  it('reads the u flag', () => {
    expect(decodeHash('#/ab+/iu')).toEqual({ source: 'ab+', flags: 'iu' });
  });

  it('reads any other hash as the whole pattern with no flags', () => {
    expect(decodeHash('#a%2Bb')).toEqual({ source: 'a+b', flags: '' });
    expect(decodeHash('#/ab+/z')).toEqual({ source: '/ab+/z', flags: '' });
  });

  it('survives a malformed percent escape', () => {
    expect(decodeHash('#100%')).toEqual({ source: '100%', flags: '' });
  });
});

describe('shareLink', () => {
  const base = 'https://example.test/rubexper/';

  it('is the page URL followed by the encoded literal', () => {
    const input = { source: 'a+', flags: 'i' };
    expect(shareLink(base, input)).toBe(`${base}#${encodeHash(input)}`);
  });

  it('has no hash for an empty pattern, even with flags', () => {
    expect(shareLink(base, { source: '', flags: 'ix' })).toBe(base);
  });
});

describe('locationHash', () => {
  it('is empty when there is no pattern, even with flags', () => {
    expect(locationHash({ source: '', flags: '' })).toBe('');
    expect(locationHash({ source: '', flags: 'ix' })).toBe('');
  });

  it('is # plus the encoded literal when there is a pattern', () => {
    const input = { source: 'a+', flags: 'i' };
    expect(locationHash(input)).toBe(`#${encodeHash(input)}`);
  });
});

describe('links with test strings', () => {
  const input = { source: 'a&b', flags: '' };

  it('reads the regex and the strings in row order', () => {
    expect(decodeLink('#%2Fa%26b%2F&t=x%20y&t=a%26b')).toEqual({ input, tests: ['x y', 'a&b'] });
  });

  it('keeps flags next to the strings', () => {
    expect(decodeLink('#%2Fa%26b%2Fi&t=1')).toEqual({ input: { source: 'a&b', flags: 'i' }, tests: ['1'] });
  });

  it('reads the u flag', () => {
    expect(decodeLink('#%2Fa%2Fu&t=1')).toEqual({ input: { source: 'a', flags: 'u' }, tests: ['1'] });
  });

  it('reads a regex-only link with no strings', () => {
    expect(decodeLink('#%2Fabc%2F')).toEqual({ input: { source: 'abc', flags: '' }, tests: [] });
  });

  it('keeps a row that holds line breaks and a literal ampersand', () => {
    const tests = ['a\nb', 'x&t=y'];
    expect(decodeLink(locationHash(input, tests)).tests).toEqual(tests);
  });

  it('reads a hand-typed bare pattern with an ampersand as the whole pattern', () => {
    expect(decodeLink('#a&b')).toEqual({ input: { source: 'a&b', flags: '' }, tests: [] });
    expect(decodeLink('#a&t=x')).toEqual({ input: { source: 'a&t=x', flags: '' }, tests: [] });
  });

  it('reads a hand-typed literal with a raw ampersand as the whole hash, not as strings', () => {
    expect(decodeLink('#/a&b/')).toEqual({ input: { source: 'a&b', flags: '' }, tests: [] });
  });

  it('reads a malformed escape in a string as text', () => {
    expect(decodeLink('#%2Fa%2F&t=100%').tests).toEqual(['100%']);
  });

  it('reads a link with any key other than t as one pattern', () => {
    expect(decodeLink('#%2Fa%2F&z=abc&t=1')).toEqual({ input: decodeHash('#%2Fa%2F&z=abc&t=1'), tests: [] });
    expect(decodeLink('#%2Fa%2F&t=1&b=2')).toEqual({ input: decodeHash('#%2Fa%2F&t=1&b=2'), tests: [] });
  });

  it('reads a hand-typed literal that ends in an ampersand as one pattern, as before', () => {
    expect(decodeLink('#/foo/&')).toEqual({ input: { source: '/foo/&', flags: '' }, tests: [] });
    expect(decodeLink('#/foo/i&')).toEqual({ input: { source: '/foo/i&', flags: '' }, tests: [] });
  });

  it('reads a hand-typed literal followed by other text as one pattern, as before', () => {
    expect(decodeLink('#/foo/i&bar')).toEqual({ input: { source: '/foo/i&bar', flags: '' }, tests: [] });
    expect(decodeLink('#%2Ffoo%2Fi&bar=1')).toEqual({ input: { source: '/foo/i&bar=1', flags: '' }, tests: [] });
  });

  it('matches decodeHash when there are no strings', () => {
    for (const hash of ['#a%2Bb', '#/ab+/i', '#/ab+/z', '#100%', '']) {
      expect(decodeLink(hash).input).toEqual(decodeHash(hash));
    }
  });
});

describe('locationHash and shareLink with strings', () => {
  const input = { source: '^\\d{4}$', flags: 'm' };

  it('is unchanged without strings', () => {
    expect(locationHash(input, [])).toBe(locationHash(input));
    expect(locationHash(input, [''])).toBe(locationHash(input));
  });

  it('adds one t part per non-empty row, in order', () => {
    expect(locationHash({ source: 'a', flags: '' }, ['x y', '', 'a&b'])).toBe('#%2Fa%2F&t=x%20y&t=a%26b');
  });

  it('round-trips through decodeLink', () => {
    const tests = ['2024', 'café \u{1F600}', 'a\r\nb'];
    expect(decodeLink(locationHash(input, tests))).toEqual({ input, tests });
  });

  it('keeps the strings when the pattern is empty', () => {
    const hash = locationHash({ source: '', flags: '' }, ['abc']);
    expect(hash).toBe('#%2F%2F&t=abc');
    expect(decodeLink(hash)).toEqual({ input: { source: '', flags: '' }, tests: ['abc'] });
  });

  it('writes a lone surrogate as U+FFFD, which is how the engine reads it', () => {
    expect(locationHash({ source: 'a', flags: '' }, ['x\uD800y'])).toBe('#%2Fa%2F&t=x%EF%BF%BDy');
  });

  it('has no hash when there is neither a pattern nor a string', () => {
    expect(locationHash({ source: '', flags: 'i' }, ['', ''])).toBe('');
  });

  it('puts the strings after the page URL', () => {
    const base = 'https://example.test/rubexper/';
    expect(shareLink(base, { source: 'a', flags: '' }, ['x'])).toBe(`${base}#%2Fa%2F&t=x`);
  });

  it('never puts a string in the query string', () => {
    expect(shareLink('https://example.test/rubexper/', input, ['me@example.test'])).not.toContain('?');
  });
});
