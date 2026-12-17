/**
 * Links the boxes of the diagram, and their lines in the panel of explanations, to their characters in the pattern input.
 * A box that the pointer is over, a box that a tap pinned, or the box under the caret gets the class `hot`, and so does its line.
 * Its characters get a mark in the mirror behind the input.
 * The box under the caret also gets its explanation in `note`, a live region that a screen reader announces.
 * A capture group item in the test box lights the box of that group, and `onHot` hears about each box that gets the light.
 * Returns a function that lights the box under the caret, or none. Call it after the diagram changes.
 */
export function linkSource(
  root: HTMLElement,
  input: HTMLInputElement,
  mirror: HTMLElement,
  diagram: HTMLElement,
  panel: HTMLElement,
  note: HTMLElement,
  tests: HTMLElement,
  onHot: (box: Element | null) => void,
) {
  let hot: Element | null = null;
  let hotLine: Element | null = null;

  const rangeOf = (box: Element): [number, number] => {
    const [start, end] = box.getAttribute('data-src')!.split('-').map(Number);
    return [start!, end!];
  };

  const boxAt = (event: Event): Element | null =>
    event.target instanceof Element ? event.target.closest('[data-src]') : null;

  // A line is its `.row`. The indent and the gaps around the lines inside a line belong to no line.
  const boxOfLine = (event: Event): Element | null => {
    const line = event.target instanceof Element ? event.target.closest('.row')?.parentElement : null;
    return line ? diagram.querySelector(`[data-src="${line.getAttribute('data-src')}"]`) : null;
  };

  // The smallest box holds the others that start and end at the same places, and a later box sits deeper in the diagram.
  function innermostBox(start: number, end: number): Element | null {
    let found: Element | null = null;
    let width = Infinity;
    for (const box of diagram.querySelectorAll('[data-src]')) {
      const [from, to] = rangeOf(box);
      if (from <= start && end <= to && to - from <= width) {
        found = box;
        width = to - from;
      }
    }
    return found;
  }

  function boxUnderCaret(): Element | null {
    if (document.activeElement !== input) return null;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? start;
    if (start !== end) return innermostBox(start, end);
    const atEnd = start === input.value.length;
    return atEnd ? innermostBox(start - 1, start) : innermostBox(start, start + 1);
  }

  function paint(): void {
    if (!hot) {
      mirror.replaceChildren();
      return;
    }
    const [start, end] = rangeOf(hot);
    const mark = document.createElement('mark');
    mark.textContent = input.value.slice(start, end);
    mirror.replaceChildren(input.value.slice(0, start), mark, input.value.slice(end));
    mirror.scrollLeft = input.scrollLeft;
  }

  // A tap or a panel line picks a box that may sit past the edge of a short input, so the input scrolls to the mark.
  function revealMark(): void {
    const mark = mirror.querySelector('mark');
    if (!mark) return;
    const margin = 8;
    const shown = input.getBoundingClientRect();
    const at = mark.getBoundingClientRect();
    if (at.left < shown.left || at.width > shown.width) input.scrollLeft -= shown.left - at.left + margin;
    else if (at.right > shown.right) input.scrollLeft += at.right - shown.right + margin;
    mirror.scrollLeft = input.scrollLeft;
  }

  function show(box: Element | null): void {
    if (box === hot) return;
    hot?.classList.remove('hot');
    hotLine?.classList.remove('hot');
    hot = box;
    hotLine = box && panel.querySelector(`[data-src="${box.getAttribute('data-src')}"]`);
    hot?.classList.add('hot');
    hotLine?.classList.add('hot');
    paint();
    onHot(hot);
  }

  // A line of the panel names a box that may sit out of sight in a wide diagram.
  function showAndReveal(box: Element | null): void {
    show(box);
    if (box) scrollBoxIntoView(box);
    revealMark();
  }

  // An item of a capture group in the test box names the box of that group, if the diagram has one.
  function showGroup(event: Event): void {
    const item = event.target instanceof Element ? event.target.closest<HTMLElement>('.groups li[data-group]') : null;
    const box = item && diagram.querySelector(`[data-capture="${item.dataset.group}"]`);
    if (box) showAndReveal(box);
    else show(boxUnderCaret());
  }

  function showLine(event: Event): void {
    const box = boxOfLine(event);
    if (box) showAndReveal(box);
    else show(boxUnderCaret());
  }

  function followCaret(): void {
    const box = boxUnderCaret();
    const moved = box !== hot;
    show(box);
    speak(box);
    if (box && moved) scrollBoxIntoView(box);
  }

  function speak(box: Element | null): void {
    const text = box?.querySelector(':scope > title')?.textContent ?? '';
    if (note.textContent !== text) note.textContent = text;
  }

  // A box that is wider than the view lines up its start at the left edge, so that its opening character stays in view.
  // The first and last box sit about 40 px inside the start and end circles, so a box that is only just visible leaves the circle cut off.
  // The scroll snaps to an end only when the box still clears the fade of the other edge there. The fade is 20 px, so the margin is wider.
  function scrollBoxIntoView(box: Element): void {
    const edge = 24;
    const snap = 64;
    const inside = diagram.getBoundingClientRect();
    const around = box.getBoundingClientRect();
    const left = around.left - inside.left - diagram.clientLeft + diagram.scrollLeft;
    const wider = around.width > diagram.clientWidth - 2 * edge;
    if (around.left < inside.left || wider) diagram.scrollLeft -= inside.left - around.left + edge;
    else if (around.right > inside.right) diagram.scrollLeft += around.right - inside.right + edge;
    const farthest = diagram.scrollWidth - diagram.clientWidth;
    const showsAt = (position: number) =>
      left - (position > 0 ? edge : 0) >= position &&
      left + around.width + (position < farthest ? edge : 0) <= position + diagram.clientWidth;
    if (diagram.scrollLeft < snap && showsAt(0)) diagram.scrollLeft = 0;
    else if (farthest - diagram.scrollLeft < snap && showsAt(farthest)) diagram.scrollLeft = farthest;
  }

  diagram.addEventListener('pointerover', (event) => show(boxAt(event) ?? boxUnderCaret()));
  // A tap ends with pointerleave and then click, and the click pins its box again.
  diagram.addEventListener('pointerleave', () => show(boxUnderCaret()));
  panel.addEventListener('pointerover', showLine);
  panel.addEventListener('pointerleave', () => show(boxUnderCaret()));
  tests.addEventListener('pointerover', showGroup);
  tests.addEventListener('pointerleave', () => show(boxUnderCaret()));
  root.addEventListener('click', (event) => {
    const target = event.target instanceof Node ? event.target : null;
    if (target && diagram.contains(target)) {
      show(boxAt(event));
      revealMark();
    } else if (target && panel.contains(target)) showLine(event);
    else if (target && tests.contains(target)) showGroup(event);
    else show(boxUnderCaret());
  });
  document.addEventListener('selectionchange', () => {
    if (document.activeElement === input) followCaret();
  });
  input.addEventListener('keyup', followCaret);
  input.addEventListener('focus', followCaret);
  input.addEventListener('blur', () => {
    show(null);
    speak(null);
  });
  input.addEventListener('scroll', () => (mirror.scrollLeft = input.scrollLeft));

  return followCaret;
}
