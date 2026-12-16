const nestedBoxes = (box: Element): Element[] =>
  [...box.querySelectorAll('[data-src]')].filter((inner) => inner.parentElement?.closest('[data-src]') === box);

/**
 * Lists one line for each box of the drawn diagram.
 * A line holds the characters of the pattern that the box draws and the explanation from the title of the box.
 * A repeat box wraps its atom in the diagram, but a reader wants to know what matches before how often.
 * So the atom comes first, then its own contents, then its quantifiers, each in a list inside the line of the atom.
 * A quantifier after the contents does not read as part of them.
 * The lines of the boxes inside a box sit in a list of their own, so a screen reader announces the nesting.
 */
export function fillExplanation(list: HTMLElement, diagram: Element, source: string): void {
  function line(box: Element): HTMLLIElement {
    const range = box.getAttribute('data-src')!;
    const [start, end] = range.split('-').map(Number);
    const item = document.createElement('li');
    item.dataset.src = range;
    const row = document.createElement('div');
    row.className = 'row';
    const code = document.createElement('code');
    code.textContent = source.slice(start, end);
    const meaning = document.createElement('span');
    meaning.textContent = box.querySelector(':scope > title')?.textContent ?? '';
    row.append(code, ' ', meaning);
    item.append(row);
    return item;
  }

  function nest(item: HTMLLIElement, inner: HTMLLIElement[]): void {
    if (!inner.length) return;
    const nested = document.createElement('ol');
    nested.setAttribute('role', 'list');
    nested.append(...inner);
    item.append(nested);
  }

  function add(box: Element): HTMLLIElement {
    const repeats: Element[] = [];
    let atom = box;
    for (let inner = nestedBoxes(atom)[0]; atom.hasAttribute('data-repeat') && inner; inner = nestedBoxes(atom)[0]) {
      repeats.unshift(atom);
      atom = inner;
    }
    const item = line(atom);
    nest(item, [...nestedBoxes(atom).map(add), ...repeats.map(line)]);
    return item;
  }

  const top = [...diagram.querySelectorAll('[data-src]')].filter((box) => !box.parentElement?.closest('[data-src]'));
  list.replaceChildren(...top.map(add));
}
