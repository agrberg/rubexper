import { describe, expect, it } from 'vitest';
import {
  renderAddIcon,
  renderDownloadIcon,
  renderFooter,
  renderHeader,
  renderRemoveIcon,
  renderSourceButton,
} from './chrome.ts';

const BASE = '/rubexper/';
const CURRENT = 'aria-current="page"';

function count(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

describe('renderHeader', () => {
  it('marks the docs link as current on the docs page', () => {
    const html = renderHeader('docs', BASE);
    expect(html).toContain(`href="/rubexper/docs.html" ${CURRENT}`);
    expect(count(html, CURRENT)).toBe(1);
  });

  it('marks only the home link as current on the home page', () => {
    const html = renderHeader('home', BASE);
    expect(html).toContain(`href="/rubexper/" ${CURRENT}`);
    expect(html).not.toContain(`href="/rubexper/docs.html" ${CURRENT}`);
    expect(count(html, CURRENT)).toBe(1);
  });

  it('leaves the regexper credit to the footer', () => {
    const html = renderHeader('home', BASE);
    expect(html).not.toContain('regexper.com');
    expect(html).not.toContain('Inspired by');
  });

  it('holds the source button once, inside the header', () => {
    for (const page of ['home', 'docs'] as const) {
      const html = renderHeader(page, BASE);
      expect(count(html, 'class="source-button"')).toBe(1);
      expect(html.indexOf('class="source-button"')).toBeLessThan(html.indexOf('</header>'));
    }
  });

  it('draws the title as the pixel wordmark', () => {
    const html = renderHeader('home', BASE);
    expect(html).toMatch(/<h1>\s*<svg[^>]*aria-label="rubexper"/);
  });

  it('has a short tagline without the library name', () => {
    const html = renderHeader('home', BASE);
    expect(html).toContain('Railroad diagrams for Ruby regular expressions.');
    expect(html).not.toContain('Onigmo');
  });
});

describe('renderSourceButton', () => {
  it('is a labelled link to the GitHub repository with a pixel icon', () => {
    const html = renderSourceButton();
    expect(html).toContain('href="https://github.com/agrberg/rubexper"');
    expect(html).toContain('aria-label="Source on GitHub"');
    expect(html).toContain('class="source-button"');
    expect(html).toContain('<svg');
  });

  it('opens in a new tab without handing the page to the new tab', () => {
    const html = renderSourceButton();
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });
});

describe('renderDownloadIcon', () => {
  it('is a decorative pixel svg with a drawn path', () => {
    const html = renderDownloadIcon();
    expect(html).toContain('<svg');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toMatch(/<path d="M\d/);
  });
});

describe.each([
  ['renderRemoveIcon', renderRemoveIcon],
  ['renderAddIcon', renderAddIcon],
])('%s', (_name, render) => {
  it('is a decorative 5 by 5 pixel svg with a drawn path', () => {
    const html = render();
    expect(html).toContain('viewBox="0 0 5 5"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toMatch(/<path d="M\d/);
  });
});

describe('renderFooter', () => {
  it("credits Jeff Avallone's regexper.com and names the license", () => {
    const html = renderFooter();
    expect(html).toContain('Inspired by Jeff Avallone');
    expect(html).toContain('href="https://regexper.com/"');
    expect(html).toContain('MIT license');
  });

  it('leaves the GitLab link to regexper.com itself', () => {
    expect(renderFooter()).not.toContain('gitlab.com');
  });

  it('links the third-party notices that the engine binary needs', () => {
    expect(renderFooter()).toContain('href="third-party-notices.txt"');
  });

  it('says inspired by, not derived from', () => {
    expect(renderFooter()).not.toContain('derived');
  });
});
