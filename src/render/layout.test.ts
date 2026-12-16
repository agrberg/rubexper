import { describe, expect, it } from 'vitest';
import type { Node } from '../parser/ast.ts';
import { parse, spanOf } from '../parser/parser.ts';
import { captureNumbers } from './layout.ts';

const numbered = (source: string): string[] => {
  const found: string[] = [];
  const visit = (node: Node, numbers: Map<Node, number>): void => {
    const number = numbers.get(node);
    if (number !== undefined) found.push(`${number}@${spanOf(node)![0]}`);
    if ('c' in node) node.c.forEach((child) => visit(child, numbers));
  };
  const root = parse(source);
  visit(root, captureNumbers(root));
  return found;
};

describe('captureNumbers', () => {
  it('counts groups in the order of their opening parentheses, nested groups after their parent', () => {
    expect(numbered('(a(b))(c)')).toEqual(['1@0', '2@2', '3@6']);
  });

  it('leaves out groups that do not capture', () => {
    expect(numbered('(?:a)(?=b)(?>c)(?i:d)(e)')).toEqual(['1@21']);
  });

  it('numbers only the named groups once the pattern has one', () => {
    expect(numbered('(a)(?<n>b)(c)(?<m>d)')).toEqual(['1@3', '2@13']);
  });

  it('numbers nothing in a pattern without groups', () => {
    expect(numbered('abc')).toEqual([]);
  });
});
