import type { Node } from '../parser/ast.ts';

const CLASS_LABELS: Readonly<Record<string, string>> = {
  '.': 'any character',
  '\\d': 'digit',
  '\\D': 'non-digit',
  '\\w': 'word character',
  '\\W': 'non-word character',
  '\\s': 'whitespace',
  '\\S': 'non-whitespace',
  '\\h': 'hex digit',
  '\\H': 'non-hex digit',
  '\\R': 'linebreak',
  '\\X': 'grapheme cluster',
};

const ANCHOR_LABELS: Readonly<Record<string, string>> = {
  '^': 'start of line',
  $: 'end of line',
  '\\A': 'start of string',
  '\\z': 'end of string',
  '\\Z': 'end of string (before a final newline)',
  '\\b': 'word boundary',
  '\\B': 'non-word boundary',
  '\\G': 'where the last match ended',
  '\\K': 'keep: reset match start',
};

const ESCAPE_NAMES: Readonly<Record<string, string>> = {
  n: 'newline',
  t: 'tab',
  r: 'carriage return',
  f: 'form feed',
  v: 'vertical tab',
  a: 'bell',
  e: 'escape',
  b: 'backspace',
};

export function leafLabel(node: Node): string {
  switch (node.k) {
    case 'lit':
      return `“${node.s}”`;
    case 'esc':
      return escapeLabel(node.s);
    case 'cls':
      return CLASS_LABELS[node.s] ?? node.s;
    case 'anchor':
      return ANCHOR_LABELS[node.s] ?? node.s;
    case 'posix': {
      const negated = node.s.startsWith('[:^');
      return `${negated ? 'not ' : ''}${node.s.slice(negated ? 3 : 2, -2)}`;
    }
    case 'prop':
      return propertyLabel(node.s);
    case 'ref':
      return referenceLabel(node.s, 'group');
    case 'call':
      return referenceLabel(node.s, 'call');
    default:
      return '';
  }
}

function escapeLabel(source: string): string {
  const body = source.slice(1);
  const named = ESCAPE_NAMES[body];
  if (named) return named;
  if (/^x/.test(body)) return `hex ${body.slice(1)}`;
  if (/^u\{/.test(body)) return `U+ ${body.slice(2, -1).trim().split(/\s+/).join(', ')}`;
  if (/^u/.test(body)) return `U+${body.slice(1).toUpperCase()}`;
  if (/^[0-7]+$/.test(body)) return `octal ${body}`;
  if (/^[cCM]/.test(body) && body.length > 1) return `control ${body}`;
  return `“${body}”`;
}

function propertyLabel(source: string): string {
  const [, letter, negation, name] = /^\\([pP])\{(\^?)(.*)\}$/.exec(source) ?? [];
  const negated = (letter === 'P') !== (negation === '^');
  return `${negated ? 'not ' : ''}property ${name}`;
}

function referenceLabel(source: string, verb: 'group' | 'call'): string {
  const target = /^\\[kg][<'](.*)[>']$/.exec(source)?.[1] ?? source.slice(1);
  if (verb === 'call') return target === '0' ? 'call whole pattern' : `call group ${target}`;
  return `same text as group ${target}`;
}

export function quantifierLabel(min: number, max: number | null): string {
  if (min === 0 && max === 1) return '';
  if (max === null) return min === 0 ? '0 or more times' : `${min} or more times`;
  if (min === max) return min === 1 ? '' : `${min} times`;
  return `${min} to ${max} times`;
}

export function groupLabel(type: string, opener: string, captureNumber: number | null): string {
  const name = /^\(\?(?:<([^>]*)>|'([^']*)')/.exec(opener);
  switch (type) {
    case 'capture':
      return captureNumber === null ? '' : `group #${captureNumber}`;
    case 'named':
      return `group “${name?.[1] ?? name?.[2]}” #${captureNumber}`;
    case 'atomic':
      return 'atomic group';
    case 'lookahead':
      return 'positive lookahead';
    case 'nlookahead':
      return 'negative lookahead';
    case 'lookbehind':
      return 'positive lookbehind';
    case 'nlookbehind':
      return 'negative lookbehind';
    case 'absence':
      return 'text without';
    case 'options':
      return optionsLabel(opener);
    case 'options_switch':
      return `${optionsLabel(opener)} until end of group or pattern`;
    default:
      return '';
  }
}

function optionsLabel(opener: string): string {
  const [, on = '', off = ''] = /^\(\?([a-z]*)(?:-([a-z]*))?/.exec(opener) ?? [];
  const parts = [on && `on: ${on}`, off && `off: ${off}`].filter(Boolean);
  return `options ${parts.join(', ')}`.trim();
}

/** `subject` is the condition as written, such as `(1)` or `(<name>)`. */
export function conditionLabel(subject: string): string {
  const named = /^\((?:<(.*)>|'(.*)')\)$/.exec(subject);
  return `if group ${named ? `“${named[1] ?? named[2]}”` : subject.slice(1, -1)} matched`;
}

const CLASS_DETAILS: Readonly<Record<string, string>> = {
  '.': 'all but a newline, unless the m flag is on',
  '\\d': '0-9',
  '\\D': 'any character that \\d does not match',
  '\\w': 'a-z, A-Z, 0-9, _',
  '\\W': 'any character that \\w does not match',
  '\\s': 'space, tab, newline, carriage return, form feed, vertical tab',
  '\\S': 'any character that \\s does not match',
  '\\h': '0-9, a-f, A-F',
  '\\H': 'any character that \\h does not match',
  '\\R': '\\r\\n, or one of \\n, \\v, \\f, \\r, U+0085, U+2028, U+2029',
  '\\X': 'one character as a reader sees it, with its combining marks',
};

// The (?u) option widens these three classes beyond ASCII.
const UNICODE_DETAILS: Readonly<Record<string, string>> = {
  '\\d': 'any Unicode digit',
  '\\w': 'any Unicode word character',
  '\\s': 'any Unicode space',
};

/** What a character class matches, or undefined for a class with no wording. `unicode` adds what (?u) widens it to. */
export function classDetail(source: string, unicode: boolean): string | undefined {
  const detail = CLASS_DETAILS[source];
  const wider = UNICODE_DETAILS[source];
  return unicode && detail && wider ? `${detail}, or ${wider} while (?u) is on` : detail;
}

const GROUP_DETAILS: Readonly<Record<string, string>> = {
  capture: 'captures the text that it matches',
  named: 'captures the text that it matches',
  atomic: 'once it matches, it does not give characters back',
  absence: 'any text that does not contain a match of what is inside',
  lookahead: 'the text ahead must match, but it is not part of the match',
  nlookahead: 'the text ahead must not match',
  lookbehind: 'the text behind must match, but it is not part of the match',
  nlookbehind: 'the text behind must not match',
};

/** What a kind of group does, or undefined when its label says it all. */
export const groupDetail = (type: string): string | undefined => GROUP_DETAILS[type];
