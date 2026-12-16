/**
 * Lists one line for each box of the drawn diagram, in the order that the boxes sit in the diagram.
 * A line holds the characters of the pattern that the box draws and the explanation from the title of the box.
 */
export function fillExplanation(list: HTMLElement, diagram: Element, source: string): void {
  const lines = [...diagram.querySelectorAll('[data-src]')].map((box) => {
    const range = box.getAttribute('data-src')!;
    const [start, end] = range.split('-').map(Number);
    let depth = 0;
    for (
      let outer = box.parentElement?.closest('[data-src]');
      outer;
      outer = outer.parentElement?.closest('[data-src]')
    ) {
      depth++;
    }
    const line = document.createElement('li');
    line.dataset.src = range;
    line.style.setProperty('--depth', String(depth));
    const code = document.createElement('code');
    code.textContent = source.slice(start, end);
    const meaning = document.createElement('span');
    meaning.textContent = box.querySelector(':scope > title')?.textContent ?? '';
    line.append(code, ' ', meaning);
    return line;
  });
  list.replaceChildren(...lines);
}
