/**
 * Links the boxes of the diagram to their characters in the pattern input.
 * A box that the pointer is over, a box that a tap pinned, or the box under the caret gets the class `hot`.
 * Its characters get a mark in the mirror behind the input.
 * Returns a function that lights the box under the caret, or none. Call it after the diagram changes.
 */
export function linkSource(root: HTMLElement, input: HTMLInputElement, mirror: HTMLElement, diagram: HTMLElement) {
  let hot: Element | null = null;

  const rangeOf = (box: Element): [number, number] => {
    const [start, end] = box.getAttribute('data-src')!.split('-').map(Number);
    return [start!, end!];
  };

  const boxAt = (event: Event): Element | null =>
    event.target instanceof Element ? event.target.closest('[data-src]') : null;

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

  function show(box: Element | null): void {
    if (box === hot) return;
    hot?.classList.remove('hot');
    hot = box;
    hot?.classList.add('hot');
    paint();
  }

  function followCaret(): void {
    const box = boxUnderCaret();
    const moved = box !== hot;
    show(box);
    if (box && moved) scrollBoxIntoView(box);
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

  diagram.addEventListener('pointerover', (event) => show(boxAt(event)));
  // A finger lifts right after a tap, so a touch keeps its box until the next tap.
  diagram.addEventListener('pointerleave', (event) => {
    if ((event as PointerEvent).pointerType !== 'touch') show(boxUnderCaret());
  });
  root.addEventListener('click', (event) =>
    show(event.target instanceof Node && diagram.contains(event.target) ? boxAt(event) : boxUnderCaret()),
  );
  document.addEventListener('selectionchange', () => {
    if (document.activeElement === input) followCaret();
  });
  input.addEventListener('keyup', followCaret);
  input.addEventListener('focus', followCaret);
  input.addEventListener('blur', () => show(null));
  input.addEventListener('scroll', () => (mirror.scrollLeft = input.scrollLeft));

  return followCaret;
}
