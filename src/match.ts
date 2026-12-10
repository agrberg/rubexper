import type { Onigmo, Regex } from 'ruby-onigmo-wasm';

export const N_FLAG_MESSAGE = 'The test box does not support the n flag. It matches UTF-8 text only.';

export interface GroupResult {
  label: string;
  value: string | null;
  span: [number, number] | null;
}

export type RowResult = { matched: false } | { matched: true; start: number; end: number; groups: GroupResult[] };

export function compilePattern(oni: Onigmo, source: string, flags: string): { regex: Regex } | { error: string } {
  if (flags.includes('n')) return { error: N_FLAG_MESSAGE };
  try {
    return { regex: oni.compile(source, flags.replace(/[^mix]/g, '')) };
  } catch (error) {
    if (error instanceof Error && error.name === 'RegexpError') return { error: error.message };
    throw error;
  }
}

export function matchRow(regex: Regex, text: string): RowResult {
  const found = regex.match(text);
  if (!found) return { matched: false };
  const nameOf = new Map<number, string>();
  for (const [name, numbers] of Object.entries(regex.names)) for (const number of numbers) nameOf.set(number, name);
  const [start, end] = found.offsets[0]!;
  const names = found.offsets.slice(1).map((_, index) => nameOf.get(index + 1) ?? String(index + 1));
  const groups = found.offsets.slice(1).map((span, index): GroupResult => ({
    label: names.filter((name) => name === names[index]).length > 1 ? `${names[index]} #${index + 1}` : names[index]!,
    value: span ? text.slice(span[0], span[1]) : null,
    span: span ? [span[0], span[1]] : null,
  }));
  return { matched: true, start, end, groups };
}
