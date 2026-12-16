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
  await expect(mark).toHaveCount(0);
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
