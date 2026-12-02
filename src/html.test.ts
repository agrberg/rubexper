import { describe, expect, it } from 'vitest';
import { details, escapeHtml } from './html.ts';

describe('escapeHtml', () => {
  it('escapes markup characters and quotes', () => {
    expect(escapeHtml('(?<verb>a&b)"\'')).toBe('(?&lt;verb&gt;a&amp;b)&quot;&#39;');
  });

  it('leaves plain text alone', () => {
    expect(escapeHtml('plain')).toBe('plain');
  });
});

describe('details', () => {
  it('wraps the body in a details element with a summary', () => {
    expect(details('T', '<p>x</p>')).toBe('<details><summary>T</summary><p>x</p></details>');
  });
});
