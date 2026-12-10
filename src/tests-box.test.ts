// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
        { label: '1', value: null },
        { label: 'year', value: 'x"y' },
      ],
    });
    await settled();

    expect([...root.querySelectorAll('.groups li')].map((item) => item.textContent)).toEqual(['1 nil', 'year "x\\"y"']);
  });
});
