import { applyPalette, renderDownloadIcon, renderFooter, renderHeader } from './chrome.ts';
import { renderExample } from './example-html.ts';
import { EXAMPLES } from './examples.ts';
import { RegexSyntaxError } from './parser/ast.ts';
import { parse } from './parser/parser.ts';
import { PALETTE } from './render/palette.ts';
import { renderSvg } from './render/svg.ts';
import { shareLink, decodeHash, locationHash, type RegexInput } from './url.ts';

applyPalette();

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  ${renderHeader('home')}
  <section id="workspace">
  <form id="form">
    <span class="slash">/</span>
    <input id="source" type="text" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" autofocus aria-label="Regular expression" />
    <span class="slash">/</span>
    <input id="flags" type="text" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" maxlength="5" pattern="[mixnu]*" aria-label="Flags" />
  </form>
  <div id="error" role="alert" hidden></div>
  <div id="diagram" aria-live="polite"></div>
  <div class="actions">
    <button type="button" id="copy-link"><span>Copy link</span></button>
    <button type="button" id="download-svg" aria-label="Download SVG">${renderDownloadIcon()}<span>SVG</span></button>
    <button type="button" id="download-png" aria-label="Download PNG">${renderDownloadIcon()}<span>PNG</span></button>
  </div>
  </section>
  <section id="examples">
    <details>
      <summary><h2>Examples</h2></summary>
      <ul></ul>
    </details>
  </section>
  ${renderFooter()}
`;

const sourceInput = app.querySelector<HTMLInputElement>('#source')!;
const flagsInput = app.querySelector<HTMLInputElement>('#flags')!;
const errorBox = app.querySelector<HTMLDivElement>('#error')!;
const diagram = app.querySelector<HTMLDivElement>('#diagram')!;
let currentSvg = '';

function currentInput(): RegexInput {
  return { source: sourceInput.value, flags: flagsInput.value.replace(/[^mixnu]/g, '') };
}

function render(): void {
  const input = currentInput();
  history.replaceState(null, '', `${location.pathname}${location.search}${locationHash(input)}`);
  if (input.source === '') {
    currentSvg = '';
    diagram.innerHTML = '';
    errorBox.hidden = true;
    return;
  }
  try {
    currentSvg = renderSvg(parse(input.source, input.flags), input.flags);
    diagram.innerHTML = currentSvg;
    errorBox.hidden = true;
  } catch (error) {
    if (!(error instanceof RegexSyntaxError)) throw error;
    currentSvg = '';
    diagram.innerHTML = '';
    errorBox.hidden = false;
    errorBox.textContent = `${error.message} (at position ${error.position})`;
  }
}

function renderExamples(): void {
  const list = app.querySelector('#examples ul')!;
  list.innerHTML = EXAMPLES.map((example) => `<li>${renderExample(example)}</li>`).join('');
  list.addEventListener('click', (event) => {
    if ((event.target as Element).closest('.show-diagram')) window.scrollTo({ top: 0 });
  });
}

function load(): void {
  const { source, flags } = decodeHash(location.hash);
  sourceInput.value = source;
  flagsInput.value = flags;
  render();
}

function download(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  URL.revokeObjectURL(url);
}

sourceInput.addEventListener('input', render);
flagsInput.addEventListener('input', render);
app.querySelector('#form')!.addEventListener('submit', (event) => event.preventDefault());
window.addEventListener('hashchange', load);

app.querySelector('#copy-link')!.addEventListener('click', async (event) => {
  const button = event.currentTarget as HTMLButtonElement;
  await navigator.clipboard.writeText(shareLink(`${location.origin}${location.pathname}`, currentInput()));
  const label = button.querySelector('span')!;
  label.textContent = 'Copied';
  setTimeout(() => (label.textContent = 'Copy link'), 1500);
});

app.querySelector('#download-svg')!.addEventListener('click', () => {
  if (currentSvg) download('regex.svg', new Blob([currentSvg], { type: 'image/svg+xml' }));
});

app.querySelector('#download-png')!.addEventListener('click', () => {
  if (!currentSvg) return;
  const image = new Image();
  image.onload = () => {
    const scale = 2;
    const canvas = Object.assign(document.createElement('canvas'), {
      width: image.width * scale,
      height: image.height * scale,
    });
    const context = canvas.getContext('2d')!;
    context.fillStyle = PALETTE.night.page;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => blob && download('regex.png', blob));
  };
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(currentSvg)}`;
});

renderExamples();
load();
