import type { RowResult } from './match.ts';

export interface Segment {
  text: string;
  group: number | null;
  /** Every group whose span holds this text, nested or not, by ascending index. */
  covers: number[];
  inMatch: boolean;
}

type Matched = Extract<RowResult, { matched: true }>;

// Where groups nest or overlap, the group with the higher number owns the character.
export function highlightSegments(text: string, { start, end, groups }: Matched): Segment[] {
  const owner = new Array<number | null>(text.length).fill(null);
  const covers = Array.from({ length: text.length }, () => [] as number[]);
  for (const [index, { span }] of groups.entries()) {
    if (!span) continue;
    owner.fill(index, span[0], span[1]);
    for (let i = span[0]; i < span[1]; i++) covers[i]!.push(index);
  }

  const runs = (from: number, to: number): Segment[] => {
    const segments: Segment[] = [];
    for (let i = from; i < to; i++) {
      const inMatch = i >= start && i < end;
      const last = segments.at(-1);
      if (last && last.group === owner[i] && last.inMatch === inMatch && last.covers.join() === covers[i]!.join())
        last.text += text[i];
      else segments.push({ text: text[i]!, group: owner[i]!, covers: covers[i]!, inMatch });
    }
    return segments;
  };

  if (start !== end) return runs(0, text.length);
  return [...runs(0, start), { text: '', group: null, covers: [], inMatch: true }, ...runs(start, text.length)];
}
