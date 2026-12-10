import type { RowResult } from './match.ts';

export interface Segment {
  text: string;
  group: number | null;
  inMatch: boolean;
}

type Matched = Extract<RowResult, { matched: true }>;

// Where groups nest or overlap, the group with the higher number owns the character.
export function highlightSegments(text: string, { start, end, groups }: Matched): Segment[] {
  const owner = new Array<number | null>(text.length).fill(null);
  for (const [index, { span }] of groups.entries()) if (span) owner.fill(index, span[0], span[1]);

  const runs = (from: number, to: number): Segment[] => {
    const segments: Segment[] = [];
    for (let i = from; i < to; i++) {
      const inMatch = i >= start && i < end;
      const last = segments.at(-1);
      if (last && last.group === owner[i] && last.inMatch === inMatch) last.text += text[i];
      else segments.push({ text: text[i]!, group: owner[i]!, inMatch });
    }
    return segments;
  };

  if (start !== end) return runs(0, text.length);
  return [...runs(0, start), { text: '', group: null, inMatch: true }, ...runs(start, text.length)];
}
