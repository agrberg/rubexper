// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CAPTURE_COLORS } from './render/palette.ts';
import type { Outcome } from './runner.ts';
import { mountTestBox } from './tests-box.ts';

const fake = vi.hoisted(() => ({
  pending: [] as { text: string; settle: (outcome: Outcome) => void }[],
  runs: 0,
  cancels: 0,
}));

// `cancel` settles nothing, so a test can deliver a reply that arrives after a newer run started.
vi.mock('./runner.ts', () => ({
  TIME_LIMIT_MS: 1000,
  Runner: class {
    run(_source: string, _flags: string, text: string): Promise<Outcome> {
      fake.runs++;
      return new Promise((settle) => fake.pending.push({ text, settle }));
    }
    cancel(): void {
      fake.cancels++;
    }
  },
}));

const MATCHED: Outcome = { matched: true, start: 0, end: 1, groups: [] };

function mount(rows: string[], onChange = vi.fn(), input = { source: 'a', flags: '' }) {
  const root = document.createElement('div');
  document.body.append(root);
  const box = mountTestBox(root, { input, rows, onChange });
  const statuses = () => [...root.querySelectorAll('.status')].map((status) => status.textContent);
  return { root, box, onChange, statuses };
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  document.body.replaceChildren();
  fake.pending.length = 0;
  fake.runs = 0;
  fake.cancels = 0;
});

describe('mountTestBox', () => {
  it('drops a reply that arrives after a newer run started', async () => {
    const { box, statuses } = mount(['a']);
    box.setRegex({ source: 'b', flags: '' });
    expect(fake.pending).toHaveLength(2);

    fake.pending[0]!.settle(MATCHED);
    await settled();
    expect(statuses()).toEqual(['']);

    fake.pending[1]!.settle({ matched: false });
    await settled();
    expect(statuses()).toEqual(['✗']);
  });

  it('shows the engine error and clears the rows that already had a result', async () => {
    const { root, statuses } = mount(['a', 'b']);
    fake.pending[0]!.settle(MATCHED);
    await settled();
    expect(statuses()).toEqual(['✓', '']);
    expect(root.querySelector('.mirror mark')).not.toBeNull();

    fake.pending[1]!.settle({ error: 'invalid pattern' });
    await settled();
    const errorBox = root.querySelector<HTMLElement>('.test-error')!;
    expect(errorBox.hidden).toBe(false);
    expect(errorBox.textContent).toBe('invalid pattern');
    expect(statuses()).toEqual(['', '']);
    expect(root.querySelector('.mirror mark')).toBeNull();
  });

  it('paints the typed text, then reports the change, then starts a new run', () => {
    const seen: { mirror: string | null | undefined; cancels: number }[] = [];
    const { root } = mount(
      [''],
      vi.fn(() => seen.push({ mirror: root.querySelector('.mirror')?.textContent, cancels: fake.cancels })),
    );
    const cancelsBefore = fake.cancels;

    const textarea = root.querySelector('textarea')!;
    textarea.value = 'abc';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));

    expect(seen).toEqual([{ mirror: 'abc​', cancels: cancelsBefore }]);
    expect(fake.cancels).toBe(cancelsBefore + 1);
  });

  it('removes the row that was clicked, not the first one', () => {
    const { root, onChange } = mount(['a', 'b', 'c']);
    root.querySelectorAll<HTMLButtonElement>('.remove-row')[1]!.click();

    expect(onChange).toHaveBeenLastCalledWith(['a', 'c']);
    expect([...root.querySelectorAll('textarea')].map((textarea) => textarea.value)).toEqual(['a', 'c']);
  });

  it('adds an empty row and puts the cursor in it', () => {
    const { root } = mount(['a']);
    root.querySelector<HTMLButtonElement>('.add-row')!.click();

    const textareas = root.querySelectorAll('textarea');
    expect(textareas).toHaveLength(2);
    expect(textareas[1]!.value).toBe('');
    expect(document.activeElement).toBe(textareas[1]);
  });

  it('replaces the rows and starts a new run when the page hands over new rows', () => {
    const { root, box } = mount(['a']);
    const runsBefore = fake.runs;
    box.setRows(['x', 'y']);

    expect([...root.querySelectorAll('textarea')].map((textarea) => textarea.value)).toEqual(['x', 'y']);
    expect(fake.runs).toBe(runsBefore + 1);

    box.setRows([]);
    expect([...root.querySelectorAll('textarea')].map((textarea) => textarea.value)).toEqual(['']);
  });

  it('runs nothing and clears the results while the pattern is empty', async () => {
    const { statuses, box } = mount(['a'], vi.fn(), { source: '', flags: '' });
    expect(fake.runs).toBe(0);

    box.setRegex({ source: 'a', flags: '' });
    fake.pending[0]!.settle(MATCHED);
    await settled();
    expect(statuses()).toEqual(['✓']);

    box.setRegex({ source: '', flags: '' });
    expect(statuses()).toEqual(['']);
    expect(fake.runs).toBe(1);
  });

  it('marks a row that ran past the time limit', async () => {
    const { root, statuses } = mount(['a']);
    fake.pending[0]!.settle({ timedOut: true });
    await settled();

    expect(statuses()).toEqual(['⏱']);
    expect(root.querySelector('.row-detail')!.textContent).toBe('stopped after 1 s');
  });

  it('lists the groups of a match, and writes nil for a group that did not take part', async () => {
    const { root } = mount(['a']);
    fake.pending[0]!.settle({
      matched: true,
      start: 0,
      end: 1,
      groups: [
        { label: '1', value: null, span: null },
        { label: 'year', value: 'x"y', span: [0, 1] },
      ],
    });
    await settled();

    const cells = [...root.querySelectorAll('.groups li')];
    expect(
      cells.map((item) => [item.querySelector('.group-label')!.textContent, item.querySelector('code')!.textContent]),
    ).toEqual([
      ['1', 'nil'],
      ['year', '"x\\"y"'],
    ]);
  });

  it('gives a group name a tooltip, so a long name that the cell cuts off can still be read', async () => {
    const { root } = mount(['a']);
    fake.pending[0]!.settle({
      matched: true,
      start: 0,
      end: 1,
      groups: [{ label: 'a_very_long_group_name', value: 'a', span: [0, 1] }],
    });
    await settled();

    expect(root.querySelector<HTMLElement>('.group-label')!.title).toBe('a_very_long_group_name');
  });

  it('marks nil but not an empty string, so the two read differently', async () => {
    const { root } = mount(['a']);
    fake.pending[0]!.settle({
      matched: true,
      start: 0,
      end: 1,
      groups: [
        { label: '1', value: null, span: null },
        { label: '2', value: '', span: [1, 1] },
      ],
    });
    await settled();

    const values = [...root.querySelectorAll('.groups code')];
    expect(values.map((code) => code.classList.contains('nil'))).toEqual([true, false]);
    expect(values.map((code) => code.textContent)).toEqual(['nil', '""']);
  });

  it('colors each group cell and each captured span with the color of its group number', async () => {
    const { root } = mount(['ab']);
    fake.pending[0]!.settle({
      matched: true,
      start: 0,
      end: 2,
      groups: [
        { label: 'x', value: 'a', span: [0, 1] },
        { label: 'y', value: 'b', span: [1, 2] },
      ],
    });
    await settled();

    const stroke = (element: Element) => (element as HTMLElement).style.getPropertyValue('--group-stroke');
    expect([...root.querySelectorAll('.groups li')].map(stroke)).toEqual([
      CAPTURE_COLORS[0].stroke,
      CAPTURE_COLORS[1].stroke,
    ]);
    const marks = [...root.querySelectorAll('.mirror mark.group')];
    expect(marks.map((mark) => mark.textContent)).toEqual(['a', 'b']);
    expect(marks.map(stroke)).toEqual([CAPTURE_COLORS[0].stroke, CAPTURE_COLORS[1].stroke]);
  });

  it('paints a match with no groups as one plain mark', async () => {
    const { root } = mount(['ab']);
    fake.pending[0]!.settle({ matched: true, start: 0, end: 2, groups: [] });
    await settled();

    const marks = root.querySelectorAll('.mirror mark');
    expect(marks).toHaveLength(1);
    expect(marks[0]!.classList.contains('group')).toBe(false);
    expect(root.querySelectorAll('.groups li')).toHaveLength(0);
  });

  it('underlines group text outside the match and leaves unmatched text unmarked', async () => {
    const { root } = mount(['abc']);
    fake.pending[0]!.settle({
      matched: true,
      start: 1,
      end: 2,
      groups: [{ label: 'peek', value: 'abc', span: [0, 3] }],
    });
    await settled();

    const marks = [...root.querySelectorAll('.mirror mark')];
    expect(marks.map((mark) => [mark.textContent, mark.classList.contains('outside')])).toEqual([
      ['a', true],
      ['b', false],
      ['c', true],
    ]);
  });

  it('draws a caret for an empty match and for no other match', async () => {
    const { root } = mount(['bbb', 'b']);
    fake.pending[0]!.settle({ matched: true, start: 0, end: 0, groups: [] });
    await settled();
    fake.pending[1]!.settle({ matched: true, start: 0, end: 1, groups: [] });
    await settled();

    const [empty, filled] = [...root.querySelectorAll('.mirror')];
    expect(empty!.querySelectorAll('mark.empty')).toHaveLength(1);
    expect(filled!.querySelectorAll('mark.empty')).toHaveLength(0);
  });
});

describe('lightGroup', () => {
  const GROUPS: Outcome = {
    matched: true,
    start: 0,
    end: 2,
    groups: [
      { label: '1', value: 'a', span: [0, 1] },
      { label: '2', value: 'b', span: [1, 2] },
    ],
  };
  const lit = (root: HTMLElement) =>
    [...root.querySelectorAll<HTMLElement>('.hot')].map(
      (part) => part.tagName + (part.dataset.group ?? part.dataset.covers),
    );

  it('lights the text and the list item of one group in every row, and only those', async () => {
    const { root, box } = mount(['ab', 'ab']);
    fake.pending[0]!.settle(GROUPS);
    await settled();
    fake.pending[1]!.settle(GROUPS);
    await settled();

    box.lightGroup(2);
    expect(lit(root)).toEqual(['MARK2', 'LI2', 'MARK2', 'LI2']);
  });

  it('keeps the light after a new result repaints the row, and clears it for null', async () => {
    const { root, box } = mount(['ab']);
    box.lightGroup(1);
    fake.pending[0]!.settle(GROUPS);
    await settled();
    expect(lit(root)).toEqual(['MARK1', 'LI1']);

    box.lightGroup(null);
    expect(lit(root)).toEqual([]);
  });

  it('lights all the text of an outer group, including the text that an inner group owns', async () => {
    const { root, box } = mount(['ab']);
    fake.pending[0]!.settle({
      matched: true,
      start: 0,
      end: 2,
      groups: [
        { label: '1', value: 'ab', span: [0, 2] },
        { label: '2', value: 'a', span: [0, 1] },
      ],
    });
    await settled();

    box.lightGroup(1);
    expect([...root.querySelectorAll('mark.hot')].map((mark) => mark.textContent)).toEqual(['a', 'b']);
    box.lightGroup(2);
    expect([...root.querySelectorAll('mark.hot')].map((mark) => mark.textContent)).toEqual(['a']);
  });

  it('lights nothing for a group that the match does not have', async () => {
    const { root, box } = mount(['ab']);
    fake.pending[0]!.settle(GROUPS);
    await settled();
    box.lightGroup(7);
    expect(lit(root)).toEqual([]);
  });
});
