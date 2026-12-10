import { pixelPath } from './pixel.ts';
import { PALETTE } from './render/palette.ts';
import { renderWordmark } from './wordmark.ts';

const SOURCE_URL = 'https://github.com/agrberg/rubexper';

export type Page = 'home' | 'docs';

export function applyPalette(): void {
  for (const [family, shades] of Object.entries(PALETTE)) {
    for (const [shade, hex] of Object.entries(shades)) {
      document.documentElement.style.setProperty(`--${family}-${shade}`, hex);
    }
  }
}

export function renderHeader(current: Page, base: string = import.meta.env.BASE_URL): string {
  const link = (page: Page, href: string, label: string): string =>
    `<a href="${href}"${page === current ? ' aria-current="page"' : ''}>${label}</a>`;
  return `
  <header>
    <h1>${renderWordmark('rubexper')}</h1>
    <p>Railroad diagrams for Ruby regular expressions.</p>
    <div class="header-row">
      <nav aria-label="Site">
        ${link('home', base, 'Home')}
        ${link('docs', `${base}docs.html`, 'Documentation')}
      </nav>
      ${renderSourceButton()}
    </div>
  </header>`;
}

// prettier-ignore
const CODE_ICON = [
  '..#....#.#...',
  '.#.....#..#..',
  '#.....#....#.',
  '.#...#....#..',
  '..#..#...#...',
];

// prettier-ignore
const DOWNLOAD_ICON = [
  '...#...',
  '...#...',
  '.#.#.#.',
  '..###..',
  '...#...',
  '.......',
  '#######',
];

// prettier-ignore
const REMOVE_ICON = [
  '#...#',
  '.#.#.',
  '..#..',
  '.#.#.',
  '#...#',
];

export function renderRemoveIcon(): string {
  return `<svg viewBox="0 0 5 5" aria-hidden="true" shape-rendering="crispEdges"><path d="${pixelPath(REMOVE_ICON)}"/></svg>`;
}

// prettier-ignore
const ADD_ICON = [
  '..#..',
  '..#..',
  '#####',
  '..#..',
  '..#..',
];

export function renderAddIcon(): string {
  return `<svg viewBox="0 0 5 5" aria-hidden="true" shape-rendering="crispEdges"><path d="${pixelPath(ADD_ICON)}"/></svg>`;
}

export function renderDownloadIcon(): string {
  return `<svg viewBox="0 0 7 7" aria-hidden="true" shape-rendering="crispEdges"><path d="${pixelPath(DOWNLOAD_ICON)}"/></svg>`;
}

// prettier-ignore
const EXPAND_ICON = [
  '##...##',
  '#.....#',
  '.......',
  '.......',
  '.......',
  '#.....#',
  '##...##',
];

export function renderExpandIcon(): string {
  return `<svg viewBox="0 0 7 7" aria-hidden="true" shape-rendering="crispEdges"><path d="${pixelPath(EXPAND_ICON)}"/></svg>`;
}

// prettier-ignore
const ACROSS_ICON = [
  '.......',
  '..#.#..',
  '.#...#.',
  '#######',
  '.#...#.',
  '..#.#..',
  '.......',
];

// prettier-ignore
const DOWN_ICON = [
  '...#...',
  '..###..',
  '.#.#.#.',
  '...#...',
  '.#.#.#.',
  '..###..',
  '...#...',
];

export function renderOrientationIcon(vertical: boolean): string {
  return `<svg viewBox="0 0 7 7" aria-hidden="true" shape-rendering="crispEdges"><path d="${pixelPath(vertical ? ACROSS_ICON : DOWN_ICON)}"/></svg>`;
}

export function renderSourceButton(): string {
  return `<a class="source-button" href="${SOURCE_URL}" target="_blank" rel="noopener noreferrer" aria-label="Source on GitHub" title="Source on GitHub"><svg viewBox="0 0 13 5" aria-hidden="true" shape-rendering="crispEdges"><path d="${pixelPath(CODE_ICON)}"/></svg></a>`;
}

export function renderFooter(): string {
  return `
  <footer>
    <p>
      Inspired by Jeff Avallone's <a href="https://regexper.com/">regexper.com</a>. Released under the
      <a href="${SOURCE_URL}/blob/main/LICENSE">MIT license</a>. Test strings use Ruby's Onigmo, see
      <a href="third-party-notices.txt">3rd-party notices</a>.
    </p>
  </footer>`;
}
