// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { mountTestBox as RealMountTestBox } from './tests-box.ts';
import { locationHash } from './url.ts';

const replaceState = vi.spyOn(history, 'replaceState');
const addWindowListener = vi.spyOn(window, 'addEventListener');
const writeText = vi.fn<(text: string) => Promise<void>>();
const setRegex = vi.fn();
const setRows = vi.fn();
const lightGroup = vi.fn();
const mountTestBox = vi.fn<typeof RealMountTestBox>(() => ({ setRegex, setRows, lightGroup }));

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
  lightGroup.mockClear();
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
    fire(box('2-3'), 'pointerover');
    expect(marked()).toBe('+');
    expect(box('2-3').classList.contains('hot')).toBe(true);

    fire($('#diagram'), 'pointerleave');
    expect(marked()).toBeNull();
    expect(box('2-3').classList.contains('hot')).toBe(false);
  });

  it('moves the mark from one box to the next', async () => {
    await start();
    type('#source', 'ab+c');
    fire(box('2-3'), 'pointerover');
    fire(box('3-4'), 'pointerover');
    expect(marked()).toBe('c');
    expect(box('2-3').classList.contains('hot')).toBe(false);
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
    fire($('#diagram'), 'pointerleave', { pointerType: 'touch' });
    box('3-4').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(marked()).toBe('c');

    $('#source').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(marked()).toBeNull();
  });

  it('clears the mark when a touch that starts on a box moves off it without a tap', async () => {
    await start();
    type('#source', 'ab+c');
    fire(box('3-4'), 'pointerover', { pointerType: 'touch' });
    fire($('#diagram'), 'pointerleave', { pointerType: 'touch' });
    expect(marked()).toBeNull();
    expect(document.querySelector('#diagram .hot')).toBeNull();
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

describe('caret link', () => {
  const marked = () => document.querySelector('.source-mirror mark')?.textContent ?? null;
  const hotBoxes = () => [...document.querySelectorAll('#diagram .hot')].map((box) => box.getAttribute('data-src'));
  const placeCaret = (start: number, end = start) => {
    const input = $<HTMLInputElement>('#source');
    input.focus();
    input.setSelectionRange(start, end);
    document.dispatchEvent(new Event('selectionchange'));
  };

  it('lights the box of the character after the caret', async () => {
    await start();
    type('#source', 'ab+c');
    placeCaret(1);
    expect(hotBoxes()).toEqual(['1-2']);
    expect(marked()).toBe('b');
  });

  it('lights the box of the character before the caret when the caret is at the end', async () => {
    await start();
    type('#source', 'ab+c');
    placeCaret(4);
    expect(hotBoxes()).toEqual(['3-4']);
  });

  it('lights the box that holds the selection, and none when no single box holds it', async () => {
    await start();
    type('#source', 'ab+c');
    placeCaret(2);
    expect(hotBoxes()).toEqual(['2-3']);
    placeCaret(1, 2);
    expect(hotBoxes()).toEqual(['1-2']);
    placeCaret(1, 3);
    expect(hotBoxes()).toEqual([]);
    expect(marked()).toBeNull();
  });

  it('lights nothing for a caret in a comment or in skipped whitespace', async () => {
    await start();
    type('#flags', 'x');
    type('#source', 'a # note');
    placeCaret(5);
    expect(hotBoxes()).toEqual([]);
    type('#source', 'a \\d');
    placeCaret(1);
    expect(hotBoxes()).toEqual([]);
    expect(marked()).toBeNull();
  });

  it('lights the merged box for a caret in whitespace between two literals', async () => {
    await start();
    type('#flags', 'x');
    type('#source', 'a b');
    placeCaret(1);
    expect(hotBoxes()).toEqual(['0-3']);
  });

  it('lights the new box after the pattern changes, and nothing after the input loses focus', async () => {
    await start();
    type('#source', 'ab');
    placeCaret(1);
    type('#source', 'xyz');
    expect(hotBoxes()).toEqual(['0-3']);
    $('#source').dispatchEvent(new FocusEvent('blur'));
    expect(hotBoxes()).toEqual([]);
  });

  it('shows the diagram before it scrolls to the box under the caret, because a hidden diagram has no size', async () => {
    await start();
    const hiddenWhenMeasured: boolean[] = [];
    const measure = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      hiddenWhenMeasured.push(Boolean($<HTMLElement>('#diagram-frame').hidden));
      return new DOMRect();
    });
    const input = $<HTMLInputElement>('#source');
    input.focus();
    type('#source', 'ab');
    measure.mockRestore();
    expect(hiddenWhenMeasured.length).toBeGreaterThan(0);
    expect(hiddenWhenMeasured).not.toContain(true);
  });

  const spoken = () => $('#caret-box').textContent;

  it('says what the box under the caret does, for a screen reader', async () => {
    await start();
    type('#source', 'ab+c');
    placeCaret(2);
    expect(spoken()).toBe('1 or more times');
    placeCaret(3);
    expect(spoken()).toBe('the character “c”');
    expect($('#caret-box').getAttribute('role')).toBe('status');
  });

  it('says nothing for a hover, for a caret in no box, or after the input loses focus', async () => {
    await start();
    type('#source', 'ab+c');
    placeCaret(2);
    $('#diagram [data-src="3-4"]').dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(spoken()).toBe('1 or more times');
    placeCaret(1, 3);
    expect(spoken()).toBe('');
    placeCaret(2);
    $('#source').dispatchEvent(new FocusEvent('blur'));
    expect(spoken()).toBe('');
  });

  it('goes back to the box under the caret when the pointer moves to the background of the diagram', async () => {
    await start();
    type('#source', 'ab+c');
    placeCaret(0);
    $('#diagram [data-src="3-4"]').dispatchEvent(new Event('pointerover', { bubbles: true }));
    $('#diagram .bg').dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(hotBoxes()).toEqual(['0-1']);
    expect(marked()).toBe('a');
  });

  it('follows a caret that moves with no selection event, as a key press can', async () => {
    await start();
    type('#source', 'ab+c');
    const input = $<HTMLInputElement>('#source');
    input.focus();
    expect(hotBoxes()).toEqual(['3-4']);
    input.setSelectionRange(1, 1);
    input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    expect(hotBoxes()).toEqual(['1-2']);
  });

  it('goes back to the box under the caret when the pointer leaves a box', async () => {
    await start();
    type('#source', 'ab+c');
    placeCaret(0);
    $('#diagram [data-src="3-4"]').dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(hotBoxes()).toEqual(['3-4']);
    $('#diagram').dispatchEvent(new Event('pointerleave'));
    expect(hotBoxes()).toEqual(['0-1']);
  });
});

describe('name of the diagram for a screen reader', () => {
  it('names the drawn diagram with its pattern and flags', async () => {
    await start();
    type('#flags', 'i');
    type('#source', 'ab+c');
    const svg = $('#diagram svg');
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('Diagram of /ab+c/i');
  });
});

describe('explanation panel', () => {
  const lines = () => [...document.querySelectorAll<HTMLLIElement>('#explanation li')];
  const hot = () =>
    [...document.querySelectorAll('.hot')].map(
      (element) => `${element.tagName.toUpperCase()}:${element.getAttribute('data-src')}`,
    );
  const fire = (target: Element, type: string) => target.dispatchEvent(new Event(type, { bubbles: true }));
  const row = (line: Element) => line.querySelector(':scope > .row')!;

  const setOpen = (open: boolean) => {
    $<HTMLDetailsElement>('#explanation').open = open;
    $('#explanation').dispatchEvent(new Event('toggle'));
  };
  const startOpen = async () => {
    await start();
    setOpen(true);
  };

  it('lists nothing while the panel is closed, and lists the lines when it opens', async () => {
    await start();
    type('#source', 'ab+c');
    expect(lines()).toEqual([]);
    setOpen(true);
    expect(lines()).toHaveLength(4);
  });

  it('keeps the lines up to date while open, and drops them when it closes', async () => {
    await startOpen();
    type('#source', 'ab');
    expect(lines()).toHaveLength(1);
    type('#source', 'a|b');
    expect(lines()).toHaveLength(3);
    setOpen(false);
    expect(lines()).toEqual([]);
    type('#source', 'abc');
    expect(lines()).toEqual([]);
  });

  it('lists a line for each drawn box in pattern order, with the source and the explanation', async () => {
    await startOpen();
    type('#source', 'ab+c');
    expect(lines().map((line) => line.dataset.src)).toEqual(['0-1', '1-2', '2-3', '3-4']);
    expect(lines()[2]!.textContent).toBe('+ 1 or more times');
    expect(lines()[2]!.querySelector('code')!.textContent).toBe('+');
  });

  const depth = (line: Element) => {
    let count = 0;
    for (let up = line.parentElement?.closest('li'); up; up = up.parentElement?.closest('li')) count++;
    return count;
  };

  it('puts the lines of the boxes inside a box in a list of their own, which a screen reader announces', async () => {
    await startOpen();
    type('#source', '(a+)');
    expect(lines().map(depth)).toEqual([0, 1, 2]);
    const lists = [...document.querySelectorAll('#explanation ol')];
    expect(lists).toHaveLength(3);
    expect(lists.map((list) => list.getAttribute('role'))).toEqual(['list', 'list', 'list']);
    expect(lines()[0]!.querySelector(':scope > ol > li')).toBe(lines()[1]);
  });

  it('lights only the row of a line, and not the lines inside it', async () => {
    await startOpen();
    type('#source', '(a+)');
    fire(row(lines()[0]!), 'pointerover');
    expect(lines()[0]!.classList.contains('hot')).toBe(true);
    expect(lines()[1]!.classList.contains('hot')).toBe(false);
    expect(lines()[0]!.querySelector(':scope > .row code')!.textContent).toBe('(a+)');
  });

  it('lists an atom, then the contents of a group, then its quantifiers, so that a quantifier does not read as part of the contents', async () => {
    await startOpen();
    type('#source', 'a{2,3}+');
    expect(lines().map((line) => `${line.dataset.src}@${depth(line)}`)).toEqual(['0-1@0', '1-6@1', '6-7@1']);
    type('#source', '(?:ab)+c');
    expect(lines().map((line) => `${line.querySelector('code')!.textContent}@${depth(line)}`)).toEqual([
      '(?:ab)@0',
      'ab@1',
      '+@1',
      'c@0',
    ]);
  });

  it('shows the source as text, and gives a comment no line', async () => {
    await startOpen();
    type('#flags', 'x');
    type('#source', 'a<b> # note');
    expect(lines().map((line) => line.querySelector('code')!.textContent)).toEqual(['a<b>']);
    expect(document.querySelector('#explanation code b')).toBeNull();
  });

  it('is hidden while no diagram is drawn', async () => {
    await startOpen();
    type('#source', 'a');
    expect($<HTMLElement>('#explanation').hidden).toBe(false);
    type('#source', '(');
    expect($<HTMLElement>('#explanation').hidden).toBe(true);
    expect(lines()).toEqual([]);
    type('#source', '');
    expect($<HTMLElement>('#explanation').hidden).toBe(true);
  });

  it('lights the box and the characters of a line under the pointer', async () => {
    await startOpen();
    type('#source', 'ab+c');
    fire(row(lines()[2]!), 'pointerover');
    expect(hot().sort()).toEqual(['G:2-3', 'LI:2-3']);
    expect(document.querySelector('.source-mirror mark')!.textContent).toBe('+');

    fire($('#explanation'), 'pointerleave');
    expect(hot()).toEqual([]);
  });

  it('keeps the box and the characters of a line that a tap lit', async () => {
    await startOpen();
    type('#source', 'ab+c');
    fire(row(lines()[2]!), 'pointerover');
    fire($('#explanation'), 'pointerleave');
    row(lines()[2]!).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(hot().sort()).toEqual(['G:2-3', 'LI:2-3']);
    expect(document.querySelector('.source-mirror mark')!.textContent).toBe('+');
  });

  it('lights the line of a box under the pointer', async () => {
    await startOpen();
    type('#source', 'ab+c');
    fire($('#diagram [data-src="3-4"]'), 'pointerover');
    expect(hot().sort()).toEqual(['G:3-4', 'LI:3-4']);
  });

  it('lights nothing for a pointer over the indent of the lines inside a line, and not the box of the line around them', async () => {
    await startOpen();
    type('#source', '(a+)');
    fire(row(lines()[1]!), 'pointerover');
    expect(hot().sort()).toEqual(['G:1-2', 'LI:1-2']);
    fire(lines()[0]!, 'pointerover');
    expect(hot()).toEqual([]);
  });

  it('lights nothing for a pointer over the heading of the panel', async () => {
    await startOpen();
    type('#source', 'ab+c');
    fire(row(lines()[0]!), 'pointerover');
    fire($('#explanation summary'), 'pointerover');
    expect(hot()).toEqual([]);
  });
});

describe('group link', () => {
  const box = (range: string) => $(`#diagram [data-src="${range}"]`);
  const fire = (target: Element, type: string) => target.dispatchEvent(new Event(type, { bubbles: true }));
  // The mocked test box draws nothing, so the page gets the list items that a real row draws.
  const item = (group: number) => {
    $('#tests-body').insertAdjacentHTML('beforeend', `<ul class="groups"><li data-group="${group}">g</li></ul>`);
    return $(`#tests-body li[data-group="${group}"]`);
  };
  const lit = () => vi.advanceTimersByTimeAsync(0);
  const start2 = async () => {
    await start(locationHash({ source: '(a)(?:b)(c)', flags: '' }, ['x']));
    await mounted();
  };

  it('lights the group in the rows when its box is lit, and clears it for a box that does not capture', async () => {
    await start2();
    fire(box('8-11'), 'pointerover');
    await lit();
    expect(lightGroup).toHaveBeenLastCalledWith(2);

    fire(box('3-8'), 'pointerover');
    await lit();
    expect(lightGroup).toHaveBeenLastCalledWith(null);
  });

  it('lights the box and the pattern characters of the group item under the pointer', async () => {
    await start2();
    fire(item(2), 'pointerover');
    await lit();
    expect(box('8-11').classList.contains('hot')).toBe(true);
    expect(document.querySelector('.source-mirror mark')?.textContent).toBe('(c)');
    expect(lightGroup).toHaveBeenLastCalledWith(2);
  });

  it('clears the light when the pointer leaves the test box', async () => {
    await start2();
    fire(item(1), 'pointerover');
    fire($('#tests-body'), 'pointerleave');
    await lit();
    expect(box('0-3').classList.contains('hot')).toBe(false);
    expect(lightGroup).toHaveBeenLastCalledWith(null);
  });

  it('lights nothing in the rows for a box inside a capture group', async () => {
    await start2();
    fire(box('1-2'), 'pointerover');
    await lit();
    expect(box('1-2').classList.contains('hot')).toBe(true);
    expect(lightGroup).toHaveBeenLastCalledWith(null);
  });

  it('keeps the box lit after a tap on a group item lifts', async () => {
    await start2();
    const tapped = item(2);
    fire(tapped, 'pointerover');
    fire($('#tests-body'), 'pointerleave');
    tapped.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await lit();
    expect(box('8-11').classList.contains('hot')).toBe(true);
    expect(lightGroup).toHaveBeenLastCalledWith(2);
  });

  it('falls back to the box under the caret when the pointer leaves, or points at a group item with no box', async () => {
    await start2();
    const input = $<HTMLInputElement>('#source');
    input.focus();
    input.setSelectionRange(9, 9);
    document.dispatchEvent(new Event('selectionchange'));
    expect(box('9-10').classList.contains('hot')).toBe(true);

    fire(item(9), 'pointerover');
    expect(box('9-10').classList.contains('hot')).toBe(true);

    fire(item(1), 'pointerover');
    fire($('#tests-body'), 'pointerleave');
    expect(box('9-10').classList.contains('hot')).toBe(true);
    expect(box('0-3').classList.contains('hot')).toBe(false);
  });

  it('lights nothing for a group item that has no box in the diagram', async () => {
    await start2();
    fire(item(9), 'pointerover');
    await lit();
    expect(document.querySelector('#diagram .hot')).toBeNull();
    expect(document.querySelector('.source-mirror mark')).toBeNull();
    expect(lightGroup).not.toHaveBeenCalledWith(9);
  });
});
