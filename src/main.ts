import {
  applyPalette,
  renderDownloadIcon,
  renderExpandIcon,
  renderFooter,
  renderHeader,
  renderOrientationIcon,
} from './chrome.ts';
import { watchDiagramBox } from './diagram-box.ts';
import { renderExample } from './example-html.ts';
import { EXAMPLES } from './examples.ts';
import { fillExplanation } from './explanation.ts';
import { RegexSyntaxError } from './parser/ast.ts';
import { parse } from './parser/parser.ts';
import { PALETTE } from './render/palette.ts';
import { diagramLabel, renderSvg } from './render/svg.ts';
import { linkSource } from './source-link.ts';
import type { TestBox } from './tests-box.ts';
import { shareLink, decodeLink, locationHash, type RegexInput } from './url.ts';

applyPalette();

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  ${renderHeader('home')}
  <main>
  <section id="workspace">
  <form id="form">
    <span class="slash">/</span>
    <span class="source-field">
      <span class="source-mirror" aria-hidden="true"></span>
      <input id="source" type="text" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" autofocus aria-label="Regular expression" />
    </span>
    <span class="slash">/</span>
    <input id="flags" type="text" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" maxlength="5" pattern="[mixnu]*" aria-label="Flags" />
  </form>
  <div id="error" role="alert" hidden></div>
  <div id="caret-box" class="visually-hidden" role="status"></div>
  <div id="diagram-frame" hidden>
    <div id="diagram" role="region" aria-label="Regex diagram" aria-live="polite"></div>
    <button type="button" id="view-full" aria-label="View full size" title="View full size">${renderExpandIcon()}</button>
    <button type="button" id="toggle-orientation"></button>
  </div>
  <details id="explanation" hidden>
    <summary>Explanation</summary>
    <ol role="list"></ol>
  </details>
  <details id="tests">
    <summary>Test strings</summary>
    <div id="tests-body"></div>
  </details>
  <div class="actions">
    <div class="button-group">
      <button type="button" id="copy-link"><span>Copy link</span></button>
      <button type="button" id="copy-link-strings" hidden><span></span></button>
    </div>
    <div class="button-group">
      <button type="button" id="download-svg" aria-label="Download SVG">${renderDownloadIcon()}<span>SVG</span></button>
      <button type="button" id="download-png" aria-label="Download PNG">${renderDownloadIcon()}<span>PNG</span></button>
    </div>
  </div>
  </section>
  <section id="examples">
    <details>
      <summary><h2>Examples</h2></summary>
      <ul></ul>
    </details>
  </section>
  </main>
  ${renderFooter()}
`;

const sourceInput = app.querySelector<HTMLInputElement>('#source')!;
const flagsInput = app.querySelector<HTMLInputElement>('#flags')!;
const errorBox = app.querySelector<HTMLDivElement>('#error')!;
const diagram = app.querySelector<HTMLDivElement>('#diagram')!;
const diagramFrame = app.querySelector<HTMLDivElement>('#diagram-frame')!;
const orientationButton = app.querySelector<HTMLButtonElement>('#toggle-orientation')!;
const explanation = app.querySelector<HTMLDetailsElement>('#explanation')!;
const refreshDiagramBox = watchDiagramBox(diagram);
const followCaret = linkSource(
  app,
  sourceInput,
  app.querySelector<HTMLElement>('.source-mirror')!,
  diagram,
  explanation,
  app.querySelector<HTMLElement>('#caret-box')!,
  app.querySelector<HTMLElement>('#tests-body')!,
  (box) => void testBox?.then((tests) => tests?.lightGroup(Number(box?.getAttribute('data-capture')) || null)),
);
explanation.addEventListener('toggle', fillPanel);
const PHONE_WIDTH = '(max-width: 600px)';
// jsdom has no `matchMedia`.
let vertical = window.matchMedia?.(PHONE_WIDTH).matches ?? false;
const testsDetails = app.querySelector<HTMLDetailsElement>('#tests')!;
const copyWithStrings = app.querySelector<HTMLButtonElement>('#copy-link-strings')!;
let currentSvg = '';
let testRows: string[] = [];
let testBox: Promise<TestBox | undefined> | undefined;
const ADDRESS_BAR_DELAY_MS = 250;
const FULL_SIZE_URL_LIFETIME_MS = 60_000;

// A bare SVG tab has no <head> for a viewport tag, so iOS Safari lays it out 980px wide and shrinks it to fit the screen.
// A vertical diagram is about as wide as a phone, so it fits the width. A horizontal one is far wider, so it keeps its size to stay readable and the reader pans.
const fullSizePage = (svg: string, fitWidth: boolean) =>
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
  `<title>Regex diagram</title>` +
  `<style>body{margin:0;background:${PALETTE.night.page}}svg{display:block${fitWidth ? ';width:100%;height:auto' : ''}}</style>${svg}`;

function currentInput(): RegexInput {
  return { source: sourceInput.value, flags: flagsInput.value.replace(/[^mixnu]/g, '') };
}

function filledRows(): string[] {
  return testRows.filter((row) => row !== '');
}

let addressBarTimer: ReturnType<typeof setTimeout> | undefined;

// Safari throws after 100 `replaceState` calls in 10 s, so the address bar waits for a pause in typing.
function writeAddressBar(): void {
  try {
    history.replaceState(null, '', `${location.pathname}${location.search}${locationHash(currentInput(), testRows)}`);
  } catch {
    // The address bar misses one update. The next pause in typing writes it again.
  }
}

function syncAddressBar(): void {
  clearTimeout(addressBarTimer);
  addressBarTimer = setTimeout(writeAddressBar, ADDRESS_BAR_DELAY_MS);
  const count = filledRows().length;
  copyWithStrings.hidden = count === 0;
  copyWithStrings.querySelector('span')!.textContent = `Copy w/ ${count} ${count === 1 ? 'test' : 'tests'}`;
}

// The engine and its Worker load here, on the first open, and not before.
function openTestBox(): Promise<TestBox | undefined> {
  const body = app.querySelector<HTMLElement>('#tests-body')!;
  testBox ??= import('./tests-box.ts')
    .then(({ mountTestBox }) =>
      mountTestBox(body, {
        input: currentInput(),
        rows: testRows,
        onChange(rows) {
          testRows = rows;
          syncAddressBar();
        },
      }),
    )
    .catch(() => {
      testBox = undefined;
      body.textContent = 'The test box did not load. Reload the page to try again.';
      return undefined;
    });
  return testBox;
}

// A closed panel holds no lines, so the page does not grow with a list that nobody reads.
function fillPanel(): void {
  const list = explanation.querySelector('ol')!;
  if (explanation.open) fillExplanation(list, diagram, sourceInput.value);
  else list.replaceChildren();
}

function showDiagram(svg: string): void {
  currentSvg = svg;
  diagram.innerHTML = svg;
  explanation.hidden = svg === '';
  fillPanel();
  diagramFrame.hidden = svg === '';
  followCaret();
  refreshDiagramBox();
}

function syncOrientationButton(): void {
  const label = vertical ? 'Draw left to right' : 'Draw top to bottom';
  orientationButton.innerHTML = renderOrientationIcon(vertical);
  orientationButton.title = label;
  orientationButton.setAttribute('aria-label', label);
}

function render(): void {
  const input = currentInput();
  syncAddressBar();
  void testBox?.then((box) => box?.setRegex(input));
  if (input.source === '') {
    showDiagram('');
    errorBox.hidden = true;
    return;
  }
  try {
    showDiagram(
      renderSvg(parse(input.source, input.flags), input.flags, vertical, diagramLabel(input.source, input.flags)),
    );
    errorBox.hidden = true;
  } catch (error) {
    if (!(error instanceof RegexSyntaxError)) throw error;
    showDiagram('');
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
  const { input, tests } = decodeLink(location.hash);
  sourceInput.value = input.source;
  flagsInput.value = input.flags;
  testRows = tests;
  render();
  if (tests.length > 0) testsDetails.open = true;
  if (testBox) void testBox.then((box) => box?.setRows(testRows));
  else if (testsDetails.open) void openTestBox();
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

testsDetails.addEventListener('toggle', () => {
  if (testsDetails.open) void openTestBox();
});

async function copyLink(event: Event, tests: string[], restoreLabel: () => void): Promise<void> {
  const button = event.currentTarget as HTMLButtonElement;
  await navigator.clipboard.writeText(shareLink(`${location.origin}${location.pathname}`, currentInput(), tests));
  button.querySelector('span')!.textContent = 'Copied';
  setTimeout(restoreLabel, 1500);
}

const copyLinkLabel = app.querySelector('#copy-link span')!;
app
  .querySelector('#copy-link')!
  .addEventListener('click', (event) => copyLink(event, [], () => (copyLinkLabel.textContent = 'Copy link')));
copyWithStrings.addEventListener('click', (event) => copyLink(event, filledRows(), syncAddressBar));

orientationButton.addEventListener('click', () => {
  vertical = !vertical;
  syncOrientationButton();
  render();
});
syncOrientationButton();

app.querySelector('#view-full')!.addEventListener('click', () => {
  if (!currentSvg) return;
  const url = URL.createObjectURL(new Blob([fullSizePage(currentSvg, vertical)], { type: 'text/html' }));
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), FULL_SIZE_URL_LIFETIME_MS);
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
