import type { Node } from '../parser/ast.ts';
import { classDetail, conditionLabel, groupDetail, groupLabel, leafLabel, quantifierLabel } from './labels.ts';

const CALL_DETAIL = {
  whole: 'match the whole pattern again here',
  group: 'match the pattern of that group again here',
};

const MODE_MEANINGS = {
  lazy: 'as few as possible',
  possessive: 'never gives characters back',
} as const;

const withDetail = (label: string, detail: string | undefined): string => (detail ? `${label}: ${detail}` : label);

/**
 * One plain-English line for a node, built from the wording in `labels.ts`.
 * `captureNumber` is the number of a group that captures, from `captureNumbers`.
 * `unicode` is true when the pattern turns on the (?u) option somewhere, from `usesUnicodeOption`.
 * A sequence gets an empty line. A node with no wording gets its own source text.
 */
export function explain(node: Node, captureNumber: number | null, unicode = false): string {
  switch (node.k) {
    case 'seq':
      return '';
    case 'lit':
      if (node.s === ' ') return 'the character space';
      return `the ${Array.from(node.s).length > 1 ? 'text' : 'character'} ${leafLabel(node)}`;
    case 'esc': {
      const label = leafLabel(node);
      return label.startsWith('“') ? `the character ${label}` : label;
    }
    case 'cls':
      return withDetail(leafLabel(node), classDetail(node.s, unicode));
    case 'anchor':
    case 'ref':
      return leafLabel(node);
    case 'posix':
      return `POSIX class ${leafLabel(node)}`;
    case 'prop': {
      const label = leafLabel(node);
      return label.startsWith('not ') ? `not Unicode ${label.slice(4)}` : `Unicode ${label}`;
    }
    case 'call':
      return `${leafLabel(node)}: ${CALL_DETAIL[/^\\g[<']0[>']$/.test(node.s) ? 'whole' : 'group']}`;
    case 'comment':
      return 'comment: ignored';
    case 'q':
      return quantifierLine(node);
    case 'group':
      return groupLine(node, captureNumber);
    case 'set':
      return setLine(node);
    case 'alt':
      return `one of ${node.c.length} alternatives, tried in order`;
    case 'cond':
      return node.t === 'open' ? conditionalLine(node) : '';
  }
}

function quantifierLine(node: Extract<Node, { k: 'q' }>): string {
  const times = quantifierLabel(node.min, node.max) || (node.min === 0 ? '0 or 1 time' : 'once');
  return node.mode === 'greedy' ? times : `${times}, ${node.mode}: ${MODE_MEANINGS[node.mode]}`;
}

function groupLine(node: Extract<Node, { k: 'group' }>, captureNumber: number | null): string {
  const label = groupLabel(node.t, node.s, captureNumber);
  if (label) return withDetail(label, groupDetail(node.t));
  return node.t === 'passive'
    ? 'non-capturing group'
    : 'group that does not capture, because the pattern has named groups';
}

function setLine(node: Extract<Node, { k: 'set' }>): string {
  if (node.t === 'range') return `a character from ${leafLabel(node.c[0]!)} to ${leafLabel(node.c[1]!)}`;
  const only = node.c[0];
  const intersects = node.c.length === 1 && only!.k === 'set' && only.t === 'intersection';
  if (intersects) return node.neg ? 'one character that is not in all of the sets' : 'one character in all of the sets';
  return node.neg ? 'one character that is not in the set' : 'one character from the set';
}

function conditionalLine(node: Extract<Node, { k: 'cond'; t: 'open' }>): string {
  const [condition] = node.c;
  const subject = condition!.k === 'cond' && condition!.t === 'condition' ? condition!.s : '';
  const otherwise = node.c.length > 2 ? 'the “else” branch' : 'continue, and consume no characters';
  return `${conditionLabel(subject)}: match the “then” branch, otherwise ${otherwise}`;
}

export function usesUnicodeOption(node: Node): boolean {
  if (node.k === 'group' && (node.t === 'options' || node.t === 'options_switch') && /^\(\?[a-z]*u/.test(node.s))
    return true;
  return 'c' in node && node.c.some(usesUnicodeOption);
}
