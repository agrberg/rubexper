import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const TEST_BOX_CHUNK = /\/tests-box-[\w-]+\.js$/;
const ENGINE_WORKER = /\/engine\.worker-[\w-]+\.js$/;
const ENGINE_WASM = /\.wasm$/;
const NOTICES_PATH = fileURLToPath(new URL('../THIRD_PARTY_NOTICES.md', import.meta.resolve('ruby-onigmo-wasm')));

function recordRequests(page: Page): string[] {
  const paths: string[] = [];
  page.on('request', (request) => paths.push(new URL(request.url()).pathname));
  return paths;
}

const matching = (paths: string[], pattern: RegExp) => paths.filter((path) => pattern.test(path));

async function openTestBox(page: Page): Promise<void> {
  await page.getByText('Test strings', { exact: true }).click();
}

test('a page with only a pattern loads no test box, Worker or engine', async ({ page }) => {
  const paths = recordRequests(page);
  await page.goto('');
  await page.locator('#source').fill('a+');
  await expect(page.locator('#diagram svg')).toBeVisible();
  await page.waitForLoadState('networkidle');

  expect(matching(paths, TEST_BOX_CHUNK)).toEqual([]);
  expect(matching(paths, ENGINE_WORKER)).toEqual([]);
  expect(matching(paths, ENGINE_WASM)).toEqual([]);
  await expect(page.locator('#copy-link-strings')).toBeHidden();
});

test('the first open loads the test box and the real engine matches a string', async ({ page }) => {
  const paths = recordRequests(page);
  await page.goto('');
  await page.locator('#source').fill('a');
  await openTestBox(page);
  await page.locator('#tests-body textarea').fill('a');

  await expect(page.locator('#tests-body .status')).toHaveText('✓');
  expect(matching(paths, TEST_BOX_CHUNK)).toHaveLength(1);
  expect(matching(paths, ENGINE_WORKER)).not.toHaveLength(0);
  expect(matching(paths, ENGINE_WASM)).not.toHaveLength(0);
  await expect(page.locator('#copy-link-strings')).toBeVisible();
});

test('a match colors its groups, and an empty match shows a caret that has a height', async ({ page }) => {
  await page.goto('');
  await page.locator('#source').fill('(?<first>a)(?<second>b)');
  await openTestBox(page);
  await page.locator('#tests-body textarea').fill('ab');

  await expect(page.locator('#tests-body .mirror mark.group')).toHaveText(['a', 'b']);
  await expect(page.locator('#tests-body .group-label')).toHaveText(['first', 'second']);
  await expect(page.locator('#tests-body .mirror mark.empty')).toHaveCount(0);

  await page.locator('#source').fill('(a*)');
  await page.locator('#tests-body textarea').fill('bbb');
  const caret = page.locator('#tests-body .mirror mark.empty');
  await expect(caret).toHaveCount(1);
  expect((await caret.boundingBox())!.height).toBeGreaterThan(0);
});

test('a row that runs past the time limit stops, and the page keeps working', async ({ page }) => {
  await page.goto('');
  await page.locator('#source').fill(String.raw`(a+)+\1$`);
  await openTestBox(page);
  await page.locator('#tests-body textarea').fill(`${'a'.repeat(5000)}b`);
  await expect(page.locator('#tests-body .status')).toHaveText('⏱', { timeout: 5000 });
  await expect(page.locator('#tests-body .row-detail')).toHaveText('stopped after 1 s');

  await page.locator('#source').fill('a');
  await expect(page.locator('#tests-body .status')).toHaveText('✓');
});

test('a test box chunk that fails to load is fetched again on the next open', async ({ page }) => {
  await page.route(TEST_BOX_CHUNK, (route) => route.abort());
  await page.goto('');
  await openTestBox(page);
  await expect(page.locator('#tests-body')).toHaveText('The test box did not load. Reload the page to try again.');

  await page.unroute(TEST_BOX_CHUNK);
  await openTestBox(page);
  await openTestBox(page);
  await expect(page.locator('#tests-body textarea')).toBeVisible();
});

const WIDE_REGEX = String.raw`\d\w\s\d\w\s\d\w\s\d\w\s\d\w\s`;
const diagramSize = async (page: Page) => (await page.locator('#diagram svg').boundingBox())!;

test('a phone draws the diagram top to bottom, and the toggle and full-size button work', async ({ browser }) => {
  const phone = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const page = await phone.newPage();
  await page.goto('');
  await page.locator('#source').fill(WIDE_REGEX);
  await expect(page.locator('#diagram svg')).toBeVisible();
  const down = await diagramSize(page);
  expect(down.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(down.height).toBeGreaterThan(down.width);

  await page.getByRole('button', { name: 'Draw left to right' }).click();
  const across = await diagramSize(page);
  expect(across.height).toBeLessThan(across.width);

  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'View full size' }).click();
  const popup = await popupPromise;
  await expect(popup.locator('svg')).toHaveCount(1);
  await phone.close();
});

test('a wide screen draws left to right and hides the full-size button', async ({ page }) => {
  await page.goto('');
  await page.locator('#source').fill(WIDE_REGEX);
  const across = await diagramSize(page);
  expect(across.height).toBeLessThan(across.width);
  await expect(page.locator('#toggle-orientation')).toBeVisible();
  await expect(page.locator('#view-full')).toBeHidden();
});

for (const pageName of ['', 'docs.html']) {
  test(`${pageName || 'index.html'} serves its icons and the notices file under the /rubexper/ base`, async ({
    page,
  }) => {
    await page.goto(pageName);
    const hrefs = await page
      .locator('link[rel~="icon"], link[rel="apple-touch-icon"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    expect(hrefs).toEqual(['/rubexper/favicon.svg', '/rubexper/favicon.png', '/rubexper/apple-touch-icon.png']);
    for (const href of hrefs) expect((await page.request.get(href!)).status()).toBe(200);

    const notices = await page.request.get('third-party-notices.txt');
    expect(notices.headers()['content-type']).toContain('text/plain');
    expect(await notices.body()).toEqual(readFileSync(NOTICES_PATH));
  });
}

test('each diagram on the docs page has a name for a screen reader', async ({ page }) => {
  await page.goto('docs.html');
  const diagrams = await page.locator('.diagram svg').all();
  expect(diagrams.length).toBeGreaterThan(10);
  for (const diagram of diagrams) {
    await expect(diagram).toHaveAttribute('role', 'img');
    await expect(diagram).toHaveAttribute('aria-label', /^Diagram of \/.+\//);
  }
});

test('a box under the pointer marks its characters in the pattern input, behind the text', async ({ page }) => {
  await page.goto('');
  await page.locator('#source').fill('ab+c');
  await page.locator('#diagram [data-src="1-2"]').hover();
  const mark = page.locator('.source-mirror mark');
  await expect(mark).toHaveText('b');

  const [markBox, inputBox] = [await mark.boundingBox(), await page.locator('#source').boundingBox()];
  expect(markBox!.y).toBeGreaterThanOrEqual(inputBox!.y);
  expect(markBox!.y + markBox!.height).toBeLessThanOrEqual(inputBox!.y + inputBox!.height);

  await page.mouse.move(0, 0);
  await expect(mark).toHaveText('c');
});

test('a long pattern keeps the mark under its characters while the input scrolls', async ({ page }) => {
  await page.goto('');
  const source = String.raw`${'x'.repeat(120)}\d`;
  await page.locator('#source').fill(source);
  await page.locator('#diagram [data-src="120-122"]').hover();
  const mark = page.locator('.source-mirror mark');
  await expect(mark).toHaveText(String.raw`\d`);
  const [markBox, inputBox] = [await mark.boundingBox(), await page.locator('#source').boundingBox()];
  expect(markBox!.x).toBeGreaterThanOrEqual(inputBox!.x);
  expect(markBox!.x + markBox!.width).toBeLessThanOrEqual(inputBox!.x + inputBox!.width);
});

test('a mouse that clicks a box and then leaves the diagram unlights the box', async ({ page }) => {
  await page.goto('');
  await page.locator('#source').fill('ab+c');
  await page.locator('#source').blur();
  const box = page.locator('#diagram [data-src="1-2"]');
  await box.hover();
  await expect(page.locator('#diagram .hot')).toHaveCount(1);
  await box.click();
  await expect(page.locator('#diagram .hot')).toHaveCount(1);

  await page.mouse.move(0, 0);
  await expect(page.locator('#diagram .hot')).toHaveCount(0);
});

test('a tap on a box whose characters are out of sight scrolls the input to them', async ({ page }) => {
  await page.goto('');
  const source = page.locator('#source');
  await source.fill(String.raw`${'x'.repeat(120)}\d`);
  await source.evaluate((input) => {
    input.scrollLeft = 0;
  });
  await page.locator('#diagram [data-src="120-122"]').click();
  const mark = page.locator('.source-mirror mark');
  await expect(mark).toHaveText(String.raw`\d`);
  await expect.poll(async () => (await mark.boundingBox())!.x).toBeGreaterThanOrEqual((await source.boundingBox())!.x);
  const [markBox, inputBox] = [await mark.boundingBox(), await source.boundingBox()];
  expect(markBox!.x + markBox!.width).toBeLessThanOrEqual(inputBox!.x + inputBox!.width);
});

test('a pointer inside the dashed frame of a group lights the group, not only its edge', async ({ page }) => {
  await page.goto('');
  const source = page.locator('#source');
  await source.fill(String.raw`a(\d\d)`);
  await source.blur();
  await expect(page.locator('#diagram .hot')).toHaveCount(0);
  const frame = (await page.locator('#diagram [data-src="1-7"] > .frame').boundingBox())!;
  await page.mouse.move(frame.x + 8, frame.y + 8);
  await expect(page.locator('#diagram .hot')).toHaveAttribute('data-src', '1-7');
  await expect(page.locator('.source-mirror mark')).toHaveText(String.raw`(\d\d)`);
});

test('the mark follows the input when the reader scrolls the input', async ({ page }) => {
  await page.goto('');
  const source = page.locator('#source');
  await source.fill(String.raw`${'x'.repeat(120)}\d`);
  await page.locator('#diagram [data-src="120-122"]').hover();
  const scrolled = () => source.evaluate((input) => input.scrollLeft);
  const mirrorScrolled = () => page.locator('.source-mirror').evaluate((mirror) => mirror.scrollLeft);
  expect(await scrolled()).toBeGreaterThan(0);

  await source.evaluate((input) => {
    input.scrollLeft = 0;
  });
  await expect.poll(mirrorScrolled).toBe(0);
});

test('a line of the explanation pans a wide diagram to its box', async ({ page }) => {
  await page.goto('');
  const source = page.locator('#source');
  await source.fill(WIDE_REGEX.repeat(3));
  await source.blur();
  await page.getByText('Explanation', { exact: true }).click();
  const diagram = page.locator('#diagram');
  const scrollLeft = () => diagram.evaluate((box) => box.scrollLeft);
  await diagram.evaluate((box) => {
    box.scrollLeft = 0;
  });
  expect(await scrollLeft()).toBe(0);

  await page.locator('#explanation .row').last().hover();
  await expect.poll(scrollLeft).toBeGreaterThan(0);
  const [hot, view] = [await page.locator('#diagram .hot').boundingBox(), await diagram.boundingBox()];
  expect(hot!.x + hot!.width).toBeLessThanOrEqual(view!.x + view!.width);
});

// Cyan base on the page and on the panel measures 7.55:1 and 6.18:1. The pale fill alone measures 1.58:1, so each mark also draws a bar of cyan base.
const CYAN_BASE = /rgb\(0, 184, 219\)/;

test('the mark in the input and the lit line of the explanation draw a bar, so they do not rely on a pale fill', async ({
  page,
}) => {
  await page.goto('');
  await page.locator('#source').fill('ab+c');
  await page.getByText('Explanation', { exact: true }).click();
  await page.locator('#diagram [data-src="2-3"]').hover();

  await expect(page.locator('.source-mirror mark')).toHaveCSS('box-shadow', CYAN_BASE);
  await expect(page.locator('#explanation li.hot > .row')).toHaveCSS('box-shadow', CYAN_BASE);
  await expect(page.locator('#explanation li:not(.hot) > .row').first()).toHaveCSS('box-shadow', 'none');
});

test('with forced colors, the mark, the lit line, and the lit box use system colors that outlines and strokes show', async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('');
  await page.locator('#source').fill(String.raw`\n\t`);
  await page.locator('#source').blur();
  await page.getByText('Explanation', { exact: true }).click();
  await page.locator('#diagram [data-src="0-2"]').hover();

  await expect(page.locator('.source-mirror')).toHaveCSS('color', 'rgba(0, 0, 0, 0)');
  await expect(page.locator('.source-mirror mark')).toHaveCSS('outline-style', 'solid');
  await expect(page.locator('#explanation li.hot > .row')).toHaveCSS('outline-style', 'solid');

  const stroke = (selector: string) =>
    page.locator(selector).evaluate((node) => node.ownerDocument.defaultView!.getComputedStyle(node).stroke);
  expect(await stroke('#diagram [data-src="0-2"] > .node')).not.toBe(await stroke('#diagram [data-src="2-4"] > .node'));

  await page.locator('#source').fill(String.raw`^\n`);
  await page.locator('#source').blur();
  await page.mouse.move(0, 0);
  await page.locator('#diagram [data-src="0-1"]').hover();
  await expect(page.locator('#diagram .hot')).toHaveAttribute('data-src', '0-1');
  const litAnchor = await stroke('#diagram [data-src="0-1"] > .node');
  await page.locator('#diagram [data-src="1-3"]').hover();
  await expect(page.locator('#diagram .hot')).toHaveAttribute('data-src', '1-3');
  expect(litAnchor).toBe(await stroke('#diagram [data-src="1-3"] > .node'));
});

test('a lit group with no frame glows, because it has no stroke of its own to thicken', async ({ page }) => {
  await page.goto('');
  await page.locator('#source').fill('x(?:a)b+');
  await page.getByText('Explanation', { exact: true }).click();
  const row = (code: string) => page.locator('#explanation .row', { has: page.locator('code', { hasText: code }) });

  await row('(?:a)').hover();
  await expect(page.locator('#diagram [data-src="1-6"]')).toHaveCSS('filter', /drop-shadow/);
  // The style of an inline SVG applies to the whole page, so the lit line of the panel must not blur.
  await expect(page.locator('#explanation li.hot')).toHaveCSS('filter', 'none');

  await row('+').hover();
  await expect(page.locator('#diagram [data-src="7-8"]')).toHaveCSS('filter', 'none');
  await row('x').hover();
  await expect(page.locator('#diagram [data-src="0-1"]')).toHaveCSS('filter', 'none');
});

// macOS moves a caret to the ends of a line with Command and an arrow, and Home and End scroll the page there.
const START_KEY = process.platform === 'darwin' ? 'Meta+ArrowLeft' : 'Home';
const END_KEY = process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End';

test('the caret pans a wide diagram to its ends, and a keyboard still pans the diagram', async ({ page }) => {
  await page.goto('');
  const source = page.locator('#source');
  await source.fill(WIDE_REGEX.repeat(3));
  const diagram = page.locator('#diagram');
  const scrollLeft = () => diagram.evaluate((box) => box.scrollLeft);
  const farthest = () => diagram.evaluate((box) => box.scrollWidth - box.clientWidth);
  expect(await farthest()).toBeGreaterThan(0);
  await expect.poll(scrollLeft).toBe(await farthest());
  await expect(page.locator('#diagram .hot')).toHaveCount(1);

  await source.press(START_KEY);
  await expect.poll(scrollLeft).toBe(0);
  await source.press(END_KEY);
  await expect.poll(scrollLeft).toBe(await farthest());

  await diagram.focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(scrollLeft).toBeLessThan(await farthest());
});

test('the caret box clears the edge fade when the diagram overflows by only a little', async ({ page }) => {
  await page.goto('');
  const source = page.locator('#source');
  const diagram = page.locator('#diagram');
  // An edge fades over 20 px, except the edge that the scroll has reached.
  const crowded = () =>
    diagram.evaluate((frame) => {
      const box = frame.querySelector('.hot')!.getBoundingClientRect();
      const view = frame.getBoundingClientRect();
      const farthest = frame.scrollWidth - frame.clientWidth;
      const startFade = frame.scrollLeft > 1 ? 20 : 0;
      const endFade = frame.scrollLeft < farthest - 1 ? 20 : 0;
      return box.left < view.left + frame.clientLeft + startFade || box.right > view.right - frame.clientLeft - endFade;
    });
  const overflow = () => diagram.evaluate((frame) => frame.scrollWidth - frame.clientWidth);

  let tried = 0;
  for (let count = 1; count < 80; count++) {
    for (const tail of ['', 'x', 'xx', 'xxx', 'xxxx', 'xxxxxx', 'xxxxxxxx']) {
      await source.fill(String.raw`\d`.repeat(count) + tail);
      const extra = await overflow();
      if (extra <= 0 || extra > 140) continue;
      tried++;
      for (const [key, where] of [
        [START_KEY, 'first box'],
        [END_KEY, 'last box'],
      ]) {
        await source.press(key);
        await expect(page.locator('#diagram .hot')).toHaveCount(1);
        expect(await crowded(), `${where}, overflow ${extra}px, ${count} digits, tail ${tail}`).toBe(false);
      }
    }
  }
  expect(tried).toBeGreaterThan(5);
});

test('a group wider than the diagram scrolls to its start, so its opening parenthesis stays in view', async ({
  page,
}) => {
  await page.goto('');
  const source = page.locator('#source');
  const diagram = page.locator('#diagram');
  await source.fill(String.raw`\d(${String.raw`\d`.repeat(60)})`);
  await source.press(START_KEY);
  await expect.poll(() => diagram.evaluate((box) => box.scrollLeft)).toBe(0);

  await source.press('ArrowRight');
  await source.press('ArrowRight');
  await expect(page.locator('#diagram .hot')).toHaveAttribute('data-src', '2-124');
  const [hot, view] = [await page.locator('#diagram .hot').boundingBox(), await diagram.boundingBox()];
  expect(hot!.width).toBeGreaterThan(view!.width);
  expect(hot!.x).toBeGreaterThanOrEqual(view!.x);
});

test('a key that leaves the caret in its box does not pan the diagram back to it', async ({ page }) => {
  await page.goto('');
  const source = page.locator('#source');
  const diagram = page.locator('#diagram');
  const scrollLeft = () => diagram.evaluate((box) => box.scrollLeft);
  await source.fill(WIDE_REGEX.repeat(3));
  await expect.poll(scrollLeft).toBeGreaterThan(0);
  await diagram.evaluate((box) => {
    box.scrollLeft = 0;
  });

  await source.press('Shift');
  expect(await scrollLeft()).toBe(0);
});

test('the caret note is not written again while its text stays the same', async ({ page }) => {
  await page.goto('');
  const source = page.locator('#source');
  await source.fill('abcd');
  const note = page.locator('#caret-box');
  await expect(note).not.toHaveText('');
  const written = await note.evaluateHandle((element) => element.firstChild!);

  await source.press('ArrowLeft');
  await expect(page.locator('#diagram .hot')).toHaveAttribute('data-src', '0-4');
  expect(await written.evaluate((text) => text.isConnected)).toBe(true);
});

test('a line of the explanation lights its box and its characters', async ({ page }) => {
  await page.goto('');
  await page.locator('#source').fill(String.raw`(?<year>\d{4})-\h+`);
  await expect(page.locator('#explanation li')).toHaveCount(0);
  await page.getByText('Explanation', { exact: true }).click();
  await expect(page.locator('#explanation li').first()).toBeVisible();

  await page.locator('#explanation .row', { hasText: 'hex digit' }).hover();
  await expect(page.locator('.source-mirror mark')).toHaveText(String.raw`\h`);
  await expect(page.locator('#diagram .hot')).toHaveCount(1);
});

test('a group in a test row lights its box and its characters, and a group box lights its text in the row', async ({
  page,
}) => {
  await page.goto('');
  await page.locator('#source').fill('(\\d+)-(?:x)?(\\d+)');
  await openTestBox(page);
  await page.locator('#tests-body textarea').fill('12-34');
  await expect(page.locator('#tests-body .groups li')).toHaveCount(2);

  await page.locator('#tests-body .groups li[data-group="2"]').hover();
  await expect(page.locator('#diagram [data-capture="2"]')).toHaveClass('hot');
  await expect(page.locator('.source-mirror mark')).toHaveText('(\\d+)');
  await expect(page.locator('#tests-body mark.group.hot')).toHaveText('34');

  await page.mouse.move(0, 0);
  await expect(page.locator('#tests-body .hot')).toHaveCount(0);

  const frame = (await page.locator('#diagram [data-capture="1"] > .frame').boundingBox())!;
  await page.mouse.move(frame.x + 8, frame.y + 8);
  await expect(page.locator('#tests-body mark.group.hot')).toHaveText('12');
  await expect(page.locator('#tests-body .groups li.hot')).toHaveCount(1);

  await page.locator('#diagram [data-src="9-10"]').hover();
  await expect(page.locator('#tests-body .hot')).toHaveCount(0);
});
