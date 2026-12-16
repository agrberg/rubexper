import { describe, expect, it } from 'vitest';
import type { Node } from '../parser/ast.ts';
import { parse } from '../parser/parser.ts';
import { explain, usesUnicodeOption } from './explain.ts';
import { captureNumbers } from './layout.ts';

function nodes(source: string, flags = ''): { node: Node; numbers: Map<Node, number> }[] {
  const root = parse(source, flags);
  const numbers = captureNumbers(root);
  const found: { node: Node; numbers: Map<Node, number> }[] = [];
  const visit = (node: Node): void => {
    found.push({ node, numbers });
    if ('c' in node) node.c.forEach(visit);
  };
  visit(root);
  return found;
}

// The first node, after the root, that has the given kind.
function meaning(source: string, kind: Node['k'], flags = ''): string {
  const { node, numbers } = nodes(source, flags).find(({ node }, index) => index > 0 && node.k === kind)!;
  return explain(node, numbers.get(node) ?? null);
}

describe('explain', () => {
  it.each([
    ['\\h', 'cls', 'hex digit: 0-9, a-f, A-F'],
    ['\\H', 'cls', 'non-hex digit: any character that \\h does not match'],
    ['\\d', 'cls', 'digit: 0-9'],
    ['\\w', 'cls', 'word character: a-z, A-Z, 0-9, _'],
    ['\\W', 'cls', 'non-word character: any character that \\w does not match'],
    ['\\D', 'cls', 'non-digit: any character that \\d does not match'],
    ['\\S', 'cls', 'non-whitespace: any character that \\s does not match'],
    ['\\X', 'cls', 'grapheme cluster: one character as a reader sees it, with its combining marks'],
    ['.', 'cls', 'any character: all but a newline, unless the m flag is on'],
    ['\\R', 'cls', 'linebreak: \\r\\n, or one of \\n, \\v, \\f, \\r, U+0085, U+2028, U+2029'],
    ['a', 'lit', 'the character “a”'],
    [' ', 'lit', 'the character space'],
    ['\\n', 'esc', 'newline'],
    ['[\\b]', 'esc', 'backspace'],
    ['\\.', 'esc', 'the character “.”'],
    ['\\x41', 'esc', 'hex 41'],
    ['^', 'anchor', 'start of line'],
    ['\\z', 'anchor', 'end of string'],
    ['[[:^alpha:]]', 'posix', 'POSIX class not alpha'],
    ['\\p{Alpha}', 'prop', 'Unicode property Alpha'],
    ['\\P{Alpha}', 'prop', 'not Unicode property Alpha'],
    ['(a)\\1', 'ref', 'same text as group 1'],
    ['(a)\\g<1>', 'call', 'call group 1: match the pattern of that group again here'],
    ['a\\g<0>', 'call', 'call whole pattern: match the whole pattern again here'],
    [String.raw`a\g'0'`, 'call', 'call whole pattern: match the whole pattern again here'],
    ['(?#note)', 'comment', 'comment: ignored'],
  ] as const)('explains %s (%s)', (source, kind, expected) => {
    expect(meaning(source, kind)).toBe(expected);
  });

  it('calls a run of several literals text', () => {
    expect(explain({ k: 'lit', s: 'abc' }, null)).toBe('the text “abc”');
  });

  it.each([
    ['a+', 'q', '1 or more times'],
    ['a*', 'q', '0 or more times'],
    ['a?', 'q', '0 or 1 time'],
    ['a{1}', 'q', 'once'],
    ['a{2,4}', 'q', '2 to 4 times'],
    ['a{3}', 'q', '3 times'],
    ['a+?', 'q', '1 or more times, lazy: as few as possible'],
    ['a*+', 'q', '0 or more times, possessive: never gives characters back'],
    ['a??', 'q', '0 or 1 time, lazy: as few as possible'],
  ] as const)('explains the quantifier in %s', (source, kind, expected) => {
    expect(meaning(source, kind)).toBe(expected);
  });

  it.each([
    ['(a)', 'group #1: captures the text that it matches'],
    ['(?<year>a)', 'group “year” #1: captures the text that it matches'],
    ['(?:a)', 'non-capturing group'],
    ['(?<n>a)(b)', 'group “n” #1: captures the text that it matches'],
    ['(?>a)', 'atomic group: once it matches, it does not give characters back'],
    ['(?=a)', 'positive lookahead: the text ahead must match, but it is not part of the match'],
    ['(?!a)', 'negative lookahead: the text ahead must not match'],
    ['(?<=a)', 'positive lookbehind: the text behind must match, but it is not part of the match'],
    ['(?<!a)', 'negative lookbehind: the text behind must not match'],
    ['(?~a)', 'text without: any text that does not contain a match of what is inside'],
    ['(?i:a)', 'options on: i'],
    ['(?i)a', 'options on: i until end of group or pattern'],
  ] as const)('explains the group in %s', (source, expected) => {
    expect(meaning(source, 'group')).toBe(expected);
  });

  it('explains a plain group that does not capture because the pattern has named groups', () => {
    const { node, numbers } = nodes('(?<n>a)(b)').filter(({ node }) => node.k === 'group')[1]!;
    expect(explain(node, numbers.get(node) ?? null)).toBe(
      'group that does not capture, because the pattern has named groups',
    );
  });

  it.each([
    ['[ab]', 'one character from the set'],
    ['[^ab]', 'one character that is not in the set'],
    ['[a-c&&[^b]]', 'one character in all of the sets'],
    ['[^a-c&&b]', 'one character that is not in all of the sets'],
  ] as const)('explains the set %s', (source, expected) => {
    expect(meaning(source, 'set')).toBe(expected);
  });

  it('explains a range inside a set', () => {
    const { node } = nodes('[a-c]').find(({ node }) => node.k === 'set' && node.t === 'range')!;
    expect(explain(node, null)).toBe('a character from “a” to “c”');
  });

  it('explains an alternation and a conditional', () => {
    expect(meaning('a|b|c', 'alt')).toBe('one of 3 alternatives, tried in order');
    expect(meaning('(a)(?(1)b|c)', 'cond')).toBe(
      'if group 1 matched: match the “then” branch, otherwise the “else” branch',
    );
  });

  it('says that a conditional with no else branch consumes nothing when the group did not match', () => {
    expect(meaning('(a)?(?(1)b)c', 'cond')).toBe(
      'if group 1 matched: match the “then” branch, otherwise continue, and consume no characters',
    );
  });

  it('gives a node that draws no box an empty explanation', () => {
    expect(explain({ k: 'seq', c: [] }, null)).toBe('');
    expect(explain({ k: 'cond', t: 'condition', s: '(1)', c: [] }, null)).toBe('');
  });

  it('shows the source of a node that has no wording, and invents no meaning', () => {
    expect(explain({ k: 'cls', s: '\\Q' }, null)).toBe('\\Q');
    expect(explain({ k: 'anchor', s: '\\Q' }, null)).toBe('\\Q');
  });
});

describe('the (?u) option in an explanation', () => {
  it.each([
    [String.raw`\d`, 'digit: 0-9, or any Unicode digit while (?u) is on'],
    [String.raw`\w`, 'word character: a-z, A-Z, 0-9, _, or any Unicode word character while (?u) is on'],
    [
      String.raw`\s`,
      'whitespace: space, tab, newline, carriage return, form feed, vertical tab, or any Unicode space while (?u) is on',
    ],
  ])('adds the Unicode note to %s only when asked', (source, expected) => {
    const [node] = parse(source).c;
    expect(explain(node!, null, true)).toBe(expected);
    expect(expected.startsWith(explain(node!, null, false))).toBe(true);
    expect(explain(node!, null, false)).not.toContain('Unicode');
  });

  it('adds no note to a class that the option does not change', () => {
    const [node] = parse(String.raw`\h`).c;
    expect(explain(node!, null, true)).toBe(explain(node!, null, false));
  });

  it.each([['(?u)\\d'], ['(?u:a)'], ['(?iu)a'], ['a(?i:(?u:b))']])('finds the option in %s', (source) => {
    expect(usesUnicodeOption(parse(source))).toBe(true);
  });

  it.each([['\\d'], ['(?i)a'], ['(?i-m:a)'], ['u'], ['(?:u)'], ['[(?u)]']])('finds no option in %s', (source) => {
    expect(usesUnicodeOption(parse(source))).toBe(false);
  });
});
