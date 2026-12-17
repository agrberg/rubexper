import { describe, expect, it } from 'vitest';
import type { Node } from '../parser/ast.ts';
import { parse, spanOf } from '../parser/parser.ts';
import { captureNumbers } from './layout.ts';
import { renderSvg } from './svg.ts';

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

describe('data-capture', () => {
  const captures = (source: string, vertical = false): string[] =>
    [...renderSvg(parse(source), '', vertical).matchAll(/<g data-src="([^"]*)"[^>]*? data-capture="(\d+)"/g)].map(
      (match) => `${match[2]}@${match[1]}`,
    );

  it('numbers the capture groups, and leaves out a group that does not capture', () => {
    expect(captures('(a)(?:b)(c)')).toEqual(['1@0-3', '2@8-11']);
  });

  it('numbers only the named groups once the pattern has one', () => {
    expect(captures('(?<y>a)(b)')).toEqual(['1@0-7']);
  });

  it('puts it on the group and not on a repeat or a literal that it holds', () => {
    expect(captures('(a)+')).toEqual(['1@0-3']);
    expect(captures('abc')).toEqual([]);
  });

  it('is the same in the vertical layout', () => {
    expect(captures('(a)(?:b)(c)', true)).toEqual(captures('(a)(?:b)(c)'));
  });
});
