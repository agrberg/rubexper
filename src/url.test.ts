import { describe, expect, it } from 'vitest';
import { commentLink, decodeHash, encodeHash, locationHash } from './url.ts';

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

describe('commentLink', () => {
  const base = 'https://example.test/rubexper/';

  it('is a Ruby comment holding the page URL and the encoded literal', () => {
    const input = { source: 'a+', flags: 'i' };
    expect(commentLink(base, input)).toBe(`# ${base}#${encodeHash(input)}`);
  });

  it('has no hash for an empty pattern, even with flags', () => {
    expect(commentLink(base, { source: '', flags: 'ix' })).toBe(`# ${base}`);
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
