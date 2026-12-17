import { CAPTURE_COLORS, captureIndex } from './render/palette.ts';
import { renderAddIcon, renderRemoveIcon } from './chrome.ts';
import type { RowResult } from './match.ts';
import { highlightSegments, type Segment } from './segments.ts';
import { Runner, TIME_LIMIT_MS, type Outcome } from './runner.ts';
import type { RegexInput } from './url.ts';

export interface TestBox {
  setRegex(input: RegexInput): void;
  setRows(rows: string[]): void;
  /** Lights the text and the list item of capture group `number` in every row. `null` clears the light. */
  lightGroup(number: number | null): void;
}

interface Options {
  input: RegexInput;
  rows: string[];
  onChange(rows: string[]): void;
}

interface Row {
  item: HTMLLIElement;
  textarea: HTMLTextAreaElement;
  mirror: HTMLDivElement;
  status: HTMLSpanElement;
  detail: HTMLDivElement;
  shown?: { text: string; outcome: Outcome };
}

export function mountTestBox(root: HTMLElement, { input, rows: initialRows, onChange }: Options): TestBox {
  root.innerHTML = `
    <div class="test-error" role="alert" hidden></div>
    <ol class="test-rows"></ol>
    <button type="button" class="add-row secondary" aria-label="Add test string">${renderAddIcon()}<span>test</span></button>`;
  const errorBox = root.querySelector<HTMLDivElement>('.test-error')!;
  const list = root.querySelector<HTMLOListElement>('.test-rows')!;
  const runner = new Runner();
  let regex = input;
  let texts: string[] = [];
  let view: Row[] = [];
  let generation = 0;
  let litGroup: number | null = null;

  function showError(message: string | null): void {
    errorBox.hidden = message === null;
    errorBox.textContent = message;
  }

  function paintSegment({ text, group, covers, inMatch }: Segment): string | HTMLElement {
    if (group === null && !inMatch) return text;
    const mark = document.createElement('mark');
    mark.textContent = text;
    mark.classList.toggle('empty', text === '');
    if (group !== null) {
      const color = CAPTURE_COLORS[captureIndex(group)]!;
      mark.classList.add('group');
      mark.dataset.covers = covers.map((index) => index + 1).join(' ');
      mark.classList.toggle('outside', !inMatch);
      mark.style.setProperty('--group-stroke', color.stroke);
      mark.style.setProperty('--group-caption', color.caption);
    }
    return mark;
  }

  function paintMirror(row: Row, text: string, match: RowResult | undefined): void {
    const parts = match?.matched ? highlightSegments(text, match).map((segment) => paintSegment(segment)) : [text];
    // A zero-width space keeps a trailing newline from collapsing, so the mirror stays as tall as the textarea.
    row.mirror.replaceChildren(...parts, '​');
  }

  function paintDetail(row: Row, outcome: Outcome): void {
    row.detail.replaceChildren();
    if ('timedOut' in outcome) {
      row.detail.textContent = `stopped after ${TIME_LIMIT_MS / 1000} s`;
    } else if ('matched' in outcome && outcome.matched) {
      const groups = document.createElement('ul');
      groups.className = 'groups';
      for (const [index, { label, value }] of outcome.groups.entries()) {
        const item = document.createElement('li');
        item.dataset.group = String(index + 1);
        const color = CAPTURE_COLORS[captureIndex(index)]!;
        item.style.setProperty('--group-stroke', color.stroke);
        item.style.setProperty('--group-caption', color.caption);
        const name = document.createElement('span');
        name.className = 'group-label';
        name.textContent = label;
        name.title = label;
        const content = document.createElement('code');
        content.textContent = value === null ? 'nil' : JSON.stringify(value);
        content.classList.toggle('nil', value === null);
        content.title = content.textContent;
        item.append(name, content);
        groups.append(item);
      }
      row.detail.append(groups);
    }
  }

  function isLit({ dataset }: HTMLElement): boolean {
    const lit = String(litGroup);
    return dataset.group === lit || (dataset.covers?.split(' ').includes(lit) ?? false);
  }

  function applyLight(scope: ParentNode): void {
    for (const part of scope.querySelectorAll<HTMLElement>('[data-group], [data-covers]'))
      part.classList.toggle('hot', litGroup !== null && isLit(part));
  }

  function paint(index: number): void {
    const row = view[index]!;
    const text = texts[index]!;
    const shown = row.shown?.text === text ? row.shown.outcome : undefined;
    paintMirror(row, text, shown && 'matched' in shown ? shown : undefined);
    row.status.className = 'status';
    row.status.textContent = '';
    row.detail.replaceChildren();
    if (!shown || text === '') return;
    paintDetail(row, shown);
    applyLight(row.item);
    if ('timedOut' in shown) {
      row.status.textContent = '⏱';
    } else if ('matched' in shown) {
      row.status.textContent = shown.matched ? '✓' : '✗';
      row.status.classList.add(shown.matched ? 'ok' : 'miss');
    }
  }

  function buildRow(index: number): Row {
    const item = document.createElement('li');
    item.innerHTML = `
      <span class="status" aria-hidden="true"></span>
      <div class="row-text">
        <div class="mirror" aria-hidden="true"></div>
        <textarea autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" aria-label="Test string"></textarea>
      </div>
      <button type="button" class="remove-row secondary" aria-label="Remove string">${renderRemoveIcon()}</button>
      <div class="row-detail" aria-live="polite"></div>`;
    const row: Row = {
      item,
      textarea: item.querySelector('textarea')!,
      mirror: item.querySelector('.mirror')!,
      status: item.querySelector('.status')!,
      detail: item.querySelector('.row-detail')!,
    };
    row.textarea.value = texts[index]!;
    row.textarea.addEventListener('input', () => {
      texts[view.indexOf(row)] = row.textarea.value;
      paint(view.indexOf(row));
      onChange([...texts]);
      void runAll();
    });
    item.querySelector('.remove-row')!.addEventListener('click', () => {
      texts.splice(view.indexOf(row), 1);
      if (texts.length === 0) texts = [''];
      rebuild();
      onChange([...texts]);
      void runAll();
    });
    return row;
  }

  function rebuild(): void {
    view = texts.map((_, index) => buildRow(index));
    list.replaceChildren(...view.map((row) => row.item));
    view.forEach((_, index) => paint(index));
  }

  async function runAll(): Promise<void> {
    const mine = ++generation;
    runner.cancel();
    if (regex.source === '') {
      showError(null);
      view.forEach((row, index) => {
        row.shown = undefined;
        paint(index);
      });
      return;
    }
    for (const [index, text] of texts.entries()) {
      const outcome = await runner.run(regex.source, regex.flags, text);
      if (mine !== generation || 'cancelled' in outcome) return;
      if ('error' in outcome) {
        showError(outcome.error);
        view.forEach((row, i) => {
          row.shown = undefined;
          paint(i);
        });
        return;
      }
      showError(null);
      view[index]!.shown = { text, outcome };
      paint(index);
    }
  }

  root.querySelector('.add-row')!.addEventListener('click', () => {
    texts.push('');
    const row = buildRow(texts.length - 1);
    view.push(row);
    list.append(row.item);
    paint(texts.length - 1);
    row.textarea.focus();
  });

  texts = initialRows.length > 0 ? [...initialRows] : [''];
  rebuild();
  void runAll();

  return {
    setRegex(next) {
      regex = next;
      void runAll();
    },
    lightGroup(number) {
      litGroup = number;
      applyLight(list);
    },
    setRows(next) {
      texts = next.length > 0 ? [...next] : [''];
      rebuild();
      void runAll();
    },
  };
}
