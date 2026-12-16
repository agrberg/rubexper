// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { mountTestBox as RealMountTestBox } from './tests-box.ts';
import { locationHash } from './url.ts';

const replaceState = vi.spyOn(history, 'replaceState');
const addWindowListener = vi.spyOn(window, 'addEventListener');
const writeText = vi.fn<(text: string) => Promise<void>>();
const setRegex = vi.fn();
const setRows = vi.fn();
const mountTestBox = vi.fn<typeof RealMountTestBox>(() => ({ setRegex, setRows }));

const LINK = { source: 'a', flags: '' };

// `main.ts` runs on import, so each test loads a fresh copy into a fresh page.
async function start(hash = ''): Promise<void> {
  document.body.innerHTML = '<div id="app"></div>';
  history.replaceState(null, '', `/${hash}`);
  replaceState.mockClear();
  vi.resetModules();
  await import('./main.ts');
}

const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;

function type(selector: string, value: string): void {
  const input = $<HTMLInputElement>(selector);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

const mounted = () => vi.waitFor(() => expect(mountTestBox).toHaveBeenCalledTimes(1));

// The real test box starts a Worker, which jsdom lacks.
beforeEach(() => {
  vi.useFakeTimers();
  setRegex.mockClear();
  setRows.mockClear();
  mountTestBox.mockClear();
  vi.doMock('./tests-box.ts', () => ({ mountTestBox }));
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});

// Every earlier copy of `main.ts` keeps its `hashchange` listener on `window` and would answer the next test's event.
afterEach(() => {
  for (const [type, listener] of addWindowListener.mock.calls)
    window.removeEventListener(type, listener as EventListener);
  addWindowListener.mockClear();
  vi.useRealTimers();
  vi.doUnmock('./tests-box.ts');
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('copy link buttons', () => {
  it('shows "Copied" on the plain button, then restores its label', async () => {
    await start();
    $<HTMLButtonElement>('#copy-link').click();
    await vi.advanceTimersByTimeAsync(0);
    expect($('#copy-link span').textContent).toBe('Copied');
    await vi.advanceTimersByTimeAsync(1500);
    expect($('#copy-link span').textContent).toBe('Copy link');
  });

  it('shows "Copied" on the button that adds the test strings, then restores its label', async () => {
    await start(locationHash(LINK, ['x']));
    expect($('#copy-link-strings span').textContent).toBe('Copy w/ 1 test');
    $<HTMLButtonElement>('#copy-link-strings').click();
    await vi.advanceTimersByTimeAsync(0);
    expect($('#copy-link-strings span').textContent).toBe('Copied');
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('&t=x'));
    await vi.advanceTimersByTimeAsync(1500);
    expect($('#copy-link-strings span').textContent).toBe('Copy w/ 1 test');
  });

  it('leaves the test strings out of the plain link, even when the page has some', async () => {
    await start(locationHash(LINK, ['x']));
    $<HTMLButtonElement>('#copy-link').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0]![0]).not.toContain('&t=');
    await mounted();
  });
});

describe('test box loading', () => {
  it('opens the test box for a link with strings', async () => {
    await start(locationHash(LINK, ['x']));
    expect($<HTMLDetailsElement>('#tests').open).toBe(true);
    await mounted();
    expect(mountTestBox.mock.calls[0]![1]).toMatchObject({ input: LINK, rows: ['x'] });
  });

  it('keeps the test box closed, and loads nothing, for a link without strings', async () => {
    await start(locationHash(LINK));
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
    expect($<HTMLDetailsElement>('#tests').open).toBe(false);
    expect(mountTestBox).not.toHaveBeenCalled();
  });

  it('tells the reader to reload when the test box does not load, and loads it again on the next open', async () => {
    vi.doMock('./tests-box.ts', () => {
      throw new Error('chunk 404');
    });
    await start();
    const details = $<HTMLDetailsElement>('#tests');
    details.open = true;
    await vi.waitFor(() =>
      expect($('#tests-body').textContent).toBe('The test box did not load. Reload the page to try again.'),
    );

    vi.doMock('./tests-box.ts', () => ({ mountTestBox }));
    vi.resetModules();
    details.open = false;
    await vi.advanceTimersByTimeAsync(0);
    details.open = true;
    await mounted();
  });

  it('forwards each edit of the pattern to the mounted box', async () => {
    await start(locationHash(LINK, ['x']));
    await mounted();
    expect(setRegex).not.toHaveBeenCalled();

    type('#source', 'ab');
    await vi.waitFor(() => expect(setRegex).toHaveBeenCalledWith({ source: 'ab', flags: '' }));
  });

  it('hands new rows to the mounted box when the link changes, and does not mount it again', async () => {
    await start(locationHash(LINK, ['x']));
    await mounted();
    expect(setRows).not.toHaveBeenCalled();

    history.replaceState(null, '', `/${locationHash(LINK, ['p', 'q'])}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await vi.waitFor(() => expect(setRows).toHaveBeenCalledWith(['p', 'q']));
    expect(mountTestBox).toHaveBeenCalledTimes(1);
  });
});

describe('"Copy w/ N tests" button', () => {
  it('stays hidden while no string is filled in', async () => {
    await start(locationHash(LINK));
    expect($<HTMLButtonElement>('#copy-link-strings').hidden).toBe(true);
  });

  it('counts only the rows that hold text', async () => {
    await start(locationHash(LINK, ['x']));
    await mounted();
    mountTestBox.mock.calls[0]![1].onChange(['x', '']);
    expect($('#copy-link-strings span').textContent).toBe('Copy w/ 1 test');
  });

  it('hides again when every row is emptied', async () => {
    await start(locationHash(LINK, ['x']));
    await mounted();
    mountTestBox.mock.calls[0]![1].onChange(['']);
    expect($<HTMLButtonElement>('#copy-link-strings').hidden).toBe(true);
  });
});

describe('address bar', () => {
  it('waits 250 ms after the last keystroke, then writes the link once', async () => {
    await start();
    type('#source', 'a');
    await vi.advanceTimersByTimeAsync(100);
    type('#source', 'ab');
    await vi.advanceTimersByTimeAsync(100);
    type('#source', 'abc');
    await vi.advanceTimersByTimeAsync(249);
    expect(replaceState).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(location.hash).toBe(locationHash({ source: 'abc', flags: '' }));
  });

  it('keeps only the flags that the engine knows in the link', async () => {
    await start();
    type('#source', 'a');
    type('#flags', 'gmq');
    await vi.advanceTimersByTimeAsync(250);
    expect(location.hash).toBe(locationHash({ source: 'a', flags: 'm' }));
  });

  it('updates the "Copy w/ N tests" label at once', async () => {
    await start(locationHash(LINK, ['x', 'y']));
    expect($('#copy-link-strings span').textContent).toBe('Copy w/ 2 tests');
    expect($<HTMLButtonElement>('#copy-link-strings').hidden).toBe(false);
    expect(replaceState).not.toHaveBeenCalled();
    await mounted();
  });

  it('does not throw when the browser refuses the update', async () => {
    await start();
    replaceState.mockImplementationOnce(() => {
      throw new DOMException('too many calls', 'SecurityError');
    });
    type('#source', 'a');
    await vi.advanceTimersByTimeAsync(250);
    expect(replaceState).toHaveBeenCalledTimes(1);

    type('#source', 'ab');
    await vi.advanceTimersByTimeAsync(250);
    expect(replaceState).toHaveBeenCalledTimes(2);
    expect(location.hash).toBe(locationHash({ source: 'ab', flags: '' }));
  });
});

describe('diagram layout', () => {
  const SEQUENCE = '\\d\\w\\s\\d\\w\\s\\d\\w\\s';
  const dimensions = () => {
    const svg = $<SVGElement>('#diagram svg');
    return { width: Number(svg.getAttribute('width')), height: Number(svg.getAttribute('height')) };
  };
  const matchMedia = (matches: boolean) =>
    Object.defineProperty(window, 'matchMedia', { value: () => ({ matches }), configurable: true });

  afterEach(() => Reflect.deleteProperty(window, 'matchMedia'));

  it('draws top to bottom on a narrow screen', async () => {
    matchMedia(true);
    await start();
    type('#source', SEQUENCE);
    expect(dimensions().height).toBeGreaterThan(dimensions().width);
    expect($('#toggle-orientation').getAttribute('aria-label')).toBe('Draw left to right');
  });

  it('draws left to right on a wide screen', async () => {
    matchMedia(false);
    await start();
    type('#source', SEQUENCE);
    expect(dimensions().width).toBeGreaterThan(dimensions().height);
    expect($('#toggle-orientation').getAttribute('aria-label')).toBe('Draw top to bottom');
  });

  it('draws left to right when the browser cannot report the screen width', async () => {
    await start();
    type('#source', SEQUENCE);
    expect(dimensions().width).toBeGreaterThan(dimensions().height);
  });

  it('switches the layout with the toggle, then back', async () => {
    matchMedia(false);
    await start();
    type('#source', SEQUENCE);
    $<HTMLButtonElement>('#toggle-orientation').click();
    expect(dimensions().height).toBeGreaterThan(dimensions().width);
    expect($('#toggle-orientation').getAttribute('aria-label')).toBe('Draw left to right');
    $<HTMLButtonElement>('#toggle-orientation').click();
    expect(dimensions().width).toBeGreaterThan(dimensions().height);
  });

  it('keeps the chosen layout while the pattern changes', async () => {
    matchMedia(false);
    await start();
    type('#source', SEQUENCE);
    $<HTMLButtonElement>('#toggle-orientation').click();
    type('#source', `${SEQUENCE}\\d`);
    expect(dimensions().height).toBeGreaterThan(dimensions().width);
  });

  it('shows the buttons only while a diagram is drawn', async () => {
    await start();
    expect($<HTMLElement>('#diagram-frame').hidden).toBe(true);
    type('#source', 'a');
    expect($<HTMLElement>('#diagram-frame').hidden).toBe(false);
    type('#source', 'a(');
    expect($<HTMLElement>('#diagram-frame').hidden).toBe(true);
    type('#source', '');
    expect($<HTMLElement>('#diagram-frame').hidden).toBe(true);
  });

  describe('view full size', () => {
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:full');
    const revokeObjectURL = vi.fn();
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);

    beforeEach(() => {
      createObjectURL.mockClear();
      revokeObjectURL.mockClear();
      open.mockClear();
      Object.assign(URL, { createObjectURL, revokeObjectURL });
    });

    afterEach(() => {
      Reflect.deleteProperty(URL, 'createObjectURL');
      Reflect.deleteProperty(URL, 'revokeObjectURL');
    });

    it('opens the drawn SVG in a new tab, then frees it a minute later', async () => {
      matchMedia(true);
      await start();
      type('#source', 'a');
      $<HTMLButtonElement>('#view-full').click();
      const blob = createObjectURL.mock.calls[0]![0];
      expect(blob.type).toBe('text/html');
      const page = await blob.text();
      expect(page).toContain('<meta charset="utf-8">');
      expect(page).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
      expect(page).toContain('<svg');
      expect(page).toContain('width:100%');
      expect(open).toHaveBeenCalledWith('blob:full', '_blank');
      expect(revokeObjectURL).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:full');
    });

    it('keeps a left-to-right diagram at its own size so the text stays readable', async () => {
      matchMedia(false);
      await start();
      type('#source', SEQUENCE);
      $<HTMLButtonElement>('#view-full').click();
      const page = await createObjectURL.mock.calls[0]![0].text();
      expect(page).toContain('<svg');
      expect(page).not.toContain('width:100%');
    });
  });
});

describe('hover link', () => {
  const marked = () => document.querySelector('.source-mirror mark')?.textContent ?? null;
  const box = (range: string) => $(`#diagram [data-src="${range}"]`);
  const fire = (target: Element, type: string, init: object = {}) =>
    target.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), init));

  it('marks the characters of the box under the pointer, and clears them when the pointer leaves', async () => {
    await start();
    type('#source', 'ab+c');
    fire(box('1-3'), 'pointerover');
    expect(marked()).toBe('b+');
    expect(box('1-3').classList.contains('hot')).toBe(true);

    fire($('#diagram'), 'pointerleave');
    expect(marked()).toBeNull();
    expect(box('1-3').classList.contains('hot')).toBe(false);
  });

  it('moves the mark from one box to the next', async () => {
    await start();
    type('#source', 'ab+c');
    fire(box('1-3'), 'pointerover');
    fire(box('3-4'), 'pointerover');
    expect(marked()).toBe('c');
    expect(box('1-3').classList.contains('hot')).toBe(false);
  });

  it('marks nothing for a pointer over the background of the diagram', async () => {
    await start();
    type('#source', 'ab');
    fire(box('0-2'), 'pointerover');
    fire($('#diagram .bg'), 'pointerover');
    expect(marked()).toBeNull();
    expect(document.querySelector('#diagram .hot')).toBeNull();
  });

  it('keeps the mark after a tap lifts, and clears it on a tap outside the diagram', async () => {
    await start();
    type('#source', 'ab+c');
    fire(box('3-4'), 'pointerover', { pointerType: 'touch' });
    box('3-4').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fire($('#diagram'), 'pointerleave', { pointerType: 'touch' });
    expect(marked()).toBe('c');

    $('#source').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(marked()).toBeNull();
  });

  it('clears the mark when the pattern changes', async () => {
    await start();
    type('#source', 'ab');
    fire(box('0-2'), 'pointerover');
    type('#source', 'abc');
    expect(marked()).toBeNull();
  });

  it('keeps the characters of the pattern readable under the mark', async () => {
    await start();
    type('#source', 'a<b');
    fire(box('0-3'), 'pointerover');
    expect($('.source-mirror').textContent).toBe('a<b');
  });
});
