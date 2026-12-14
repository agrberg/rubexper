// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { watchDiagramBox } from './diagram-box.ts';

function setGeometry(element: HTMLElement, values: Record<string, number>): void {
  for (const [name, value] of Object.entries(values))
    Object.defineProperty(element, name, { value, configurable: true });
}

function box({ scrollLeft = 0, clientWidth = 100, scrollWidth = 300 } = {}): HTMLDivElement {
  const element = document.createElement('div');
  element.innerHTML = '<svg width="2393.6" height="268"></svg>';
  setGeometry(element, { scrollLeft, clientWidth, scrollWidth });
  return element;
}

const edges = (element: HTMLElement) => [element.hasAttribute('data-at-start'), element.hasAttribute('data-at-end')];

describe('watchDiagramBox', () => {
  it('marks the start edge when scrolled all the way left', () => {
    const element = box({ scrollLeft: 0 });
    watchDiagramBox(element);
    expect(edges(element)).toEqual([true, false]);
  });

  it('marks neither edge in the middle', () => {
    const element = box({ scrollLeft: 100 });
    watchDiagramBox(element);
    expect(edges(element)).toEqual([false, false]);
  });

  it('marks the end edge when scrolled all the way right', () => {
    const element = box({ scrollLeft: 200 });
    watchDiagramBox(element);
    expect(edges(element)).toEqual([false, true]);
  });

  it('marks both edges when the content fits, so nothing fades', () => {
    const element = box({ clientWidth: 300, scrollWidth: 300 });
    watchDiagramBox(element);
    expect(edges(element)).toEqual([true, true]);
  });

  it('updates the edges on scroll', () => {
    const element = box({ scrollLeft: 0 });
    watchDiagramBox(element);
    setGeometry(element, { scrollLeft: 200 });
    element.dispatchEvent(new Event('scroll'));
    expect(edges(element)).toEqual([false, true]);
  });

  it('updates the edges on window resize', () => {
    const element = box({ scrollLeft: 0 });
    watchDiagramBox(element);
    setGeometry(element, { clientWidth: 300 });
    window.dispatchEvent(new Event('resize'));
    expect(edges(element)).toEqual([true, true]);
  });

  it('updates the edges when the caller refreshes after a redraw', () => {
    const element = box({ scrollLeft: 0 });
    const refresh = watchDiagramBox(element);
    setGeometry(element, { scrollLeft: 200 });
    refresh();
    expect(edges(element)).toEqual([false, true]);
  });

  it('makes the box a keyboard tab stop only while the content overflows', () => {
    const element = box({ clientWidth: 100, scrollWidth: 300 });
    const refresh = watchDiagramBox(element);
    expect(element.getAttribute('tabindex')).toBe('0');
    setGeometry(element, { clientWidth: 300 });
    refresh();
    expect(element.hasAttribute('tabindex')).toBe(false);
    setGeometry(element, { clientWidth: 100 });
    refresh();
    expect(element.getAttribute('tabindex')).toBe('0');
  });

  it('gives the diagram width to CSS and tolerates an empty box', () => {
    const element = box();
    watchDiagramBox(element);
    expect(element.querySelector('svg')!.style.getPropertyValue('--w')).toBe('2393.6');
    expect(() => watchDiagramBox(document.createElement('div'))).not.toThrow();
  });
});
