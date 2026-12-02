export interface RegexInput {
  source: string;
  flags: string;
}

const LITERAL = /^\/(.*)\/([mixnu]*)$/s;

// Always a /…/ literal, so a pattern that itself looks like /a/ stays unambiguous.
export function encodeHash({ source, flags }: RegexInput): string {
  return encodeURIComponent(`/${source}/${flags}`);
}

// An empty pattern leaves the URL bare, so a first visit does not redirect.
export function locationHash(input: RegexInput): string {
  return input.source === '' ? '' : `#${encodeHash(input)}`;
}

export function commentLink(pageUrl: string, input: RegexInput): string {
  return `# ${pageUrl}${locationHash(input)}`;
}

export function decodeHash(hash: string): RegexInput {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  let text: string;
  try {
    text = decodeURIComponent(raw);
  } catch {
    text = raw;
  }
  const literal = LITERAL.exec(text);
  return literal ? { source: literal[1]!, flags: literal[2]! } : { source: text, flags: '' };
}
