import { describe, expect, it } from 'vitest';
import { renderExample } from './example-html.ts';
import { EXAMPLES, type Example } from './examples.ts';
import { encodeHash } from './url.ts';

const LOG_LINE = EXAMPLES.find((example) => example.source.includes('(?<verb>'))!;

describe('renderExample', () => {
  it('puts the escaped title in the summary', () => {
    const example: Example = { title: 'A <b> & B', source: 'a', flags: '', note: 'n' };
    expect(renderExample(example)).toContain('<summary>A &lt;b&gt; &amp; B</summary>');
  });

  it('shows pattern characters as text, not markup', () => {
    const html = renderExample(LOG_LINE);
    expect(html).toContain('(?&lt;verb&gt;');
    expect(html).not.toContain('(?<verb>');
  });

  it('links to the pattern through the hash, escaped for the attribute', () => {
    const { source, flags } = LOG_LINE;
    const html = renderExample(LOG_LINE);
    expect(html).toContain(`href="#${encodeHash({ source, flags })}"`);
    expect(html).toContain('class="show-diagram"');
  });

  it('keeps the note in the body', () => {
    expect(renderExample(EXAMPLES[0]!)).toContain(EXAMPLES[0]!.note.slice(0, 20));
  });
});
