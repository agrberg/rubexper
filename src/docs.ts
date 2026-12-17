import { applyPalette, renderFooter, renderHeader } from './chrome.ts';
import { CONSTRUCTS, JOKE, ORIGINS_HTML, type Construct } from './docs-content.ts';
import { details, escapeHtml } from './html.ts';
import { parse } from './parser/parser.ts';
import { diagramLabel, renderSvg } from './render/svg.ts';
import { encodeHash } from './url.ts';

applyPalette();

function diagram({ source, flags }: Construct): string {
  return `<div class="diagram">${renderSvg(parse(source, flags), flags, false, diagramLabel(source, flags))}</div>`;
}

function renderConstruct(construct: Construct): string {
  const { title, source, flags, text } = construct;
  const href = `${import.meta.env.BASE_URL}#${escapeHtml(encodeHash({ source, flags }))}`;
  const body = `
    <p>${escapeHtml(text)}</p>
    <code>${escapeHtml(`/${source}/${flags}`)}</code>
    ${diagram(construct)}
    <a href="${href}">Open in editor</a>`;
  return `<li>${details(escapeHtml(title), body)}</li>`;
}

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  ${renderHeader('docs')}
  <main class="docs">
    <p class="tagline">A regex diagram is worth <code>/${escapeHtml(JOKE.source)}/</code></p>
    ${diagram(JOKE)}
    <section>
      <h2>Reading railroad diagrams</h2>
      <p>
        Start at the left and follow the line to the right. A branch is a choice between paths. A loop repeats the
        part it circles. An arrow marks the preferred path. A string matches when you can reach the right edge.
      </p>
    </section>
    <section>
      <h2>Where Ruby regexes come from</h2>
      ${ORIGINS_HTML}
    </section>
    <section>
      <h2>Constructs</h2>
      <ul class="constructs">${CONSTRUCTS.map(renderConstruct).join('')}</ul>
    </section>
  </main>
  ${renderFooter()}
`;
