export interface RegexInput {
  source: string;
  flags: string;
}

export interface Link {
  input: RegexInput;
  tests: string[];
}

const LITERAL = /^\/(.*)\/([mixnu]*)$/s;

// Always a /…/ literal, so a pattern that itself looks like /a/ stays unambiguous.
export function encodeHash({ source, flags }: RegexInput): string {
  return encodeURIComponent(`/${source}/${flags}`);
}

// Each non-empty string adds `&t=…` after the literal. `encodeURIComponent` escapes `&`, so the first raw `&` ends the literal.
export function locationHash(input: RegexInput, tests: readonly string[] = []): string {
  const rows = tests.filter((row) => row !== '');
  if (input.source === '' && rows.length === 0) return '';
  return `#${[encodeHash(input), ...rows.map((row) => `t=${encodeURIComponent(row.toWellFormed())}`)].join('&')}`;
}

export function shareLink(pageUrl: string, input: RegexInput, tests: readonly string[] = []): string {
  return `${pageUrl}${locationHash(input, tests)}`;
}

function decodeText(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function decodeHash(hash: string): RegexInput {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const text = decodeText(raw);
  const literal = LITERAL.exec(text);
  return literal ? { source: literal[1]!, flags: literal[2]! } : { source: text, flags: '' };
}

// A hash counts as a link with strings only when a valid /…/flags literal comes first and at least one part follows, each
// with the key `t`. Anything else is one pattern, as `#a&b`, `#/foo/i&bar`, and `#/foo/&` were before.
export function decodeLink(hash: string): Link {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const split = raw.indexOf('&');
  if (split !== -1 && LITERAL.test(decodeText(raw.slice(0, split)))) {
    const parts = new URLSearchParams(raw.slice(split + 1));
    const keys = [...parts.keys()];
    if (keys.length > 0 && keys.every((key) => key === 't')) {
      return { input: decodeHash(raw.slice(0, split)), tests: parts.getAll('t') };
    }
  }
  return { input: decodeHash(hash), tests: [] };
}
