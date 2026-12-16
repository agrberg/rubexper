/**
 * Links the boxes of the diagram to their characters in the pattern input.
 * A box that the pointer is over, or that a tap pinned, gets the class `hot`, and its characters get a mark in the mirror behind the input.
 * Returns a function that clears the link, for use when the diagram changes.
 */
export function linkSource(root: HTMLElement, input: HTMLInputElement, mirror: HTMLElement, diagram: HTMLElement) {
  let hot: Element | null = null;

  const rangeOf = (box: Element): [number, number] => {
    const [start, end] = box.getAttribute('data-src')!.split('-').map(Number);
    return [start!, end!];
  };

  const boxAt = (event: Event): Element | null =>
    event.target instanceof Element ? event.target.closest('[data-src]') : null;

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

  diagram.addEventListener('pointerover', (event) => show(boxAt(event)));
  // A finger lifts right after a tap, so a touch keeps its box until the next tap.
  diagram.addEventListener('pointerleave', (event) => {
    if ((event as PointerEvent).pointerType !== 'touch') show(null);
  });
  root.addEventListener('click', (event) =>
    show(event.target instanceof Node && diagram.contains(event.target) ? boxAt(event) : null),
  );
  input.addEventListener('scroll', () => (mirror.scrollLeft = input.scrollLeft));

  return () => show(null);
}
