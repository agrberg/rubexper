import type { Example } from './examples.ts';
import { details, escapeHtml } from './html.ts';
import { encodeHash } from './url.ts';

export function renderExample({ title, source, flags, note }: Example): string {
  const body = `
    <code>${escapeHtml(`/${source}/${flags}`)}</code>
    <p>${escapeHtml(note)}</p>
    <a class="show-diagram" href="#${escapeHtml(encodeHash({ source, flags }))}">Show diagram</a>`;
  return details(escapeHtml(title), body);
}
