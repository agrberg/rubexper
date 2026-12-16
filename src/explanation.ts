const nestedBoxes = (box: Element): Element[] =>
  [...box.querySelectorAll('[data-src]')].filter((inner) => inner.parentElement?.closest('[data-src]') === box);

/**
 * Lists one line for each box of the drawn diagram.
 * A line holds the characters of the pattern that the box draws and the explanation from the title of the box.
 * A repeat box wraps its atom in the diagram, but a reader wants to know what matches before how often.
 * So the atom comes first, then its own contents, then its quantifiers, each one level below the atom.
 * A quantifier after the contents does not read as part of them.
 */
export function fillExplanation(list: HTMLElement, diagram: Element, source: string): void {
  const lines: HTMLLIElement[] = [];

  function line(box: Element, depth: number): HTMLLIElement {
    const range = box.getAttribute('data-src')!;
    const [start, end] = range.split('-').map(Number);
    const item = document.createElement('li');
    item.dataset.src = range;
    item.style.setProperty('--depth', String(depth));
    const code = document.createElement('code');
    code.textContent = source.slice(start, end);
    const meaning = document.createElement('span');
    meaning.textContent = box.querySelector(':scope > title')?.textContent ?? '';
    item.append(code, ' ', meaning);
    return item;
  }

  function add(box: Element, depth: number): void {
    const repeats: Element[] = [];
    let atom = box;
    for (let inner = nestedBoxes(atom)[0]; atom.hasAttribute('data-repeat') && inner; inner = nestedBoxes(atom)[0]) {
      repeats.unshift(atom);
      atom = inner;
    }
    lines.push(line(atom, depth));
    for (const inner of nestedBoxes(atom)) add(inner, depth + 1);
    for (const repeat of repeats) lines.push(line(repeat, depth + 1));
  }

  for (const box of diagram.querySelectorAll('[data-src]')) {
    if (!box.parentElement?.closest('[data-src]')) add(box, 0);
  }
  list.replaceChildren(...lines);
}
