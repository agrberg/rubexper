const EDGE_TOLERANCE_PX = 1;

/**
 * Marks which ends of a sideways-scrolling box have more content, and exposes the diagram width to CSS.
 * The box is a tab stop only while it scrolls, so a keyboard can pan it and nothing else gains a stop.
 */
export function watchDiagramBox(box: HTMLElement): () => void {
  const refresh = (): void => {
    const svg = box.querySelector('svg');
    if (svg) svg.style.setProperty('--w', svg.getAttribute('width') ?? '0');
    if (box.scrollWidth - box.clientWidth > EDGE_TOLERANCE_PX) box.setAttribute('tabindex', '0');
    else box.removeAttribute('tabindex');
    box.toggleAttribute('data-at-start', box.scrollLeft <= EDGE_TOLERANCE_PX);
    box.toggleAttribute('data-at-end', box.scrollLeft + box.clientWidth >= box.scrollWidth - EDGE_TOLERANCE_PX);
  };
  box.addEventListener('scroll', refresh, { passive: true });
  window.addEventListener('resize', refresh);
  refresh();
  return refresh;
}
