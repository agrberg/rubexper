import { describe, expect, it } from 'vitest';
import corpus from '../../spec/corpus.txt?raw';
import corpusX from '../../spec/corpus_x.txt?raw';
import { RegexSyntaxError, type Node } from './ast.ts';
import { parse, quantifierSpanOf, spanOf } from './parser.ts';

const items = (source: string, flags = '') => parse(source, flags).c;

describe('parse', () => {
  it('treats a quantifier after an interval as a nested repeat, as Ruby does', () => {
    const [outer] = items('a{2,3}+');
    expect(outer).toMatchObject({ k: 'q', min: 1, max: null, mode: 'greedy' });
    expect((outer as { c: unknown[] }).c[0]).toMatchObject({ k: 'q', min: 2, max: 3 });
  });

  it('accepts a quantifier after an anchor or look-around, as Ruby does', () => {
    for (const source of ['^*', '(?=a)*', '\\b*']) expect(() => parse(source)).not.toThrow();
  });

  it('reads a leading ] in a class as a member, as Regexp.new does', () => {
    expect(items('[]a]')).toEqual([
      {
        k: 'set',
        t: 'character',
        neg: false,
        c: [
          { k: 'lit', s: ']' },
          { k: 'lit', s: 'a' },
        ],
      },
    ]);
  });

  it('ends the extended mode of an inline (?x:…) group at its closing paren', () => {
    expect(items('(?x: a ) b')).toHaveLength(3);
    expect(items('(?x: a ) b').map((n) => n.k)).toEqual(['group', 'lit', 'lit']);
  });

  it('does not skip whitespace without the x flag', () => {
    expect(items('a b').map((n) => n.k)).toEqual(['lit', 'lit', 'lit']);
  });

  it('reports the position of the unmatched group opener', () => {
    expect(() => parse('ab(c')).toThrow(expect.objectContaining({ name: 'RegexSyntaxError', position: 2 }));
  });

  it('rejects numbered references when named groups exist', () => {
    expect(() => parse('(?<n>a)(b)\\2')).toThrow(RegexSyntaxError);
  });

  it('allows alternatives of different widths at the top of a look-behind only', () => {
    expect(() => parse('(?<=a|bc)d')).not.toThrow();
    expect(() => parse('(?<=(?:a|bc))d')).toThrow(RegexSyntaxError);
  });
});

const childrenOf = (node: Node): Node[] => ('c' in node ? node.c : []);

function walk(node: Node, visit: (node: Node, parent: Node | undefined) => void, parent?: Node): void {
  visit(node, parent);
  for (const child of childrenOf(node)) walk(child, visit, node);
}

const patterns = (text: string) => text.split('\n').filter((line) => line !== '');

const cases: [string, string][] = [
  ...patterns(corpus).map((source): [string, string] => [source, '']),
  ...patterns(corpusX).map((source): [string, string] => [source, 'x']),
];

describe('spanOf', () => {
  it.each(cases)('covers every node of %j (flags %j) with a range that fits its source', (source, flags) => {
    const root = parse(source, flags);
    expect(spanOf(root)).toEqual([0, source.length]);
    walk(root, (node, parent) => {
      const span = spanOf(node);
      expect(span, JSON.stringify(node)).toBeDefined();
      const [start, end] = span!;
      const text = source.slice(start, end);
      if ('s' in node && node.k !== 'group') expect(text).toBe(node.s);
      if (node.k === 'group' && node.t !== 'options_switch') {
        expect(text.startsWith(node.s)).toBe(true);
        expect(text.endsWith(')')).toBe(true);
      }
      if (parent) {
        const [parentStart, parentEnd] = spanOf(parent)!;
        expect(start).toBeGreaterThanOrEqual(parentStart);
        expect(end).toBeLessThanOrEqual(parentEnd);
      }
      let previousEnd = start;
      for (const child of childrenOf(node)) {
        if (node.k === 'q') continue;
        const [childStart, childEnd] = spanOf(child)!;
        expect(childStart).toBeGreaterThanOrEqual(previousEnd);
        previousEnd = childEnd;
      }
    });
  });

  it('skips whitespace in extended mode and keeps it as a literal otherwise', () => {
    expect(spanOf(items('a b', 'x')[1]!)).toEqual([2, 3]);
    expect(items('a b').map((node) => spanOf(node))).toEqual([
      [0, 1],
      [1, 2],
      [2, 3],
    ]);
  });

  it('follows an inline x switch in the middle of a pattern', () => {
    expect(items('(?x: a ) b').map((node) => spanOf(node))).toEqual([
      [0, 8],
      [8, 9],
      [9, 10],
    ]);
    expect(spanOf(items('(?x)a b').at(-1)!)).toEqual([6, 7]);
    const group = items('(?x: a ) b')[0] as { c: Node[] };
    expect(spanOf(group.c[0]!)).toEqual([5, 6]);
  });

  it('counts a character outside the basic plane as two units', () => {
    const [quantified] = items('😀+');
    expect(spanOf(quantified!)).toEqual([0, 3]);
    expect(spanOf((quantified as { c: [Node] }).c[0])).toEqual([0, 2]);
  });

  it('starts a nested quantifier where its inner quantifier starts', () => {
    const [outer] = items('a{2,3}+');
    const [inner] = (outer as { c: [Node] }).c;
    expect(spanOf(outer!)).toEqual([0, 7]);
    expect(spanOf(inner)).toEqual([0, 6]);
  });

  it('gives an empty branch a range with no width', () => {
    const [alternation] = items('a|');
    const branches = (alternation as { c: Node[] }).c;
    expect(branches.map((branch) => spanOf(branch))).toEqual([
      [0, 1],
      [2, 2],
    ]);
  });

  it('has no range for a node that the parser did not build', () => {
    expect(spanOf({ k: 'lit', s: 'a' })).toBeUndefined();
  });

  it('keeps the ranges of two parses apart', () => {
    const [first] = items('ab');
    const [second] = items('xyz');
    expect(spanOf(first!)).toEqual([0, 1]);
    expect(spanOf(second!)).toEqual([0, 1]);
    expect(first).not.toBe(second);
  });
});

describe('quantifierSpanOf', () => {
  const quantifiers = (source: string, flags = ''): Node[] => {
    const found: Node[] = [];
    walk(parse(source, flags), (node) => node.k === 'q' && found.push(node));
    return found;
  };

  it('covers only the characters of the quantifier, whatever it repeats', () => {
    const [outer, inner] = quantifiers('a{2,3}+');
    expect(quantifierSpanOf(outer!)).toEqual([6, 7]);
    expect(quantifierSpanOf(inner!)).toEqual([1, 6]);
    expect(quantifiers('(?:ab)*?').map((node) => quantifierSpanOf(node))).toEqual([[6, 8]]);
    expect(quantifiers('😀+').map((node) => quantifierSpanOf(node))).toEqual([[2, 3]]);
  });

  it('skips the whitespace between an atom and its quantifier in extended mode', () => {
    expect(quantifiers('a +', 'x').map((node) => quantifierSpanOf(node))).toEqual([[2, 3]]);
  });

  it.each(cases)('slices a quantifier from %j (flags %j)', (source, flags) => {
    for (const node of quantifiers(source, flags)) {
      const [start, end] = quantifierSpanOf(node)!;
      // https://agrberg.github.io/rubexper/#%2F%5E%28%3F%3A%5B%2A%2B%3F%5D%7C%5C%7B%5Cd%2A%28%3F%3A%2C%5Cd%2A%29%3F%5C%7D%29%5B%3F%2B%5D%3F%24%2F
      expect(source.slice(start, end)).toMatch(/^(?:[*+?]|\{\d*(?:,\d*)?\})[?+]?$/);
      expect(end).toBe(spanOf(node)![1]);
      expect(start).toBeGreaterThanOrEqual(spanOf((node as { c: [Node] }).c[0])![1]);
    }
  });

  it('has no range for a node that is not a quantifier, or that the parser did not build', () => {
    expect(quantifierSpanOf(items('a')[0]!)).toBeUndefined();
    expect(quantifierSpanOf({ k: 'q', min: 0, max: null, mode: 'greedy', c: [{ k: 'lit', s: 'a' }] })).toBeUndefined();
  });
});
