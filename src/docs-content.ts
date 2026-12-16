import { details } from './html.ts';
import type { RegexInput } from './url.ts';

export interface Construct extends RegexInput {
  title: string;
  text: string;
}

export const JOKE: Construct = { title: 'A regex diagram is worth', source: '\\w{1000}', flags: '', text: '' };

export const CONSTRUCTS: readonly Construct[] = [
  {
    title: 'Literals',
    source: 'abc',
    flags: '',
    text: 'A literal matches exactly the text it shows. The diagram draws each run of plain characters in one box.',
  },
  {
    title: 'Character classes',
    source: '[a-z&&[^aeiou]]',
    flags: '',
    text: 'A class matches one character from a set. A ^ at the start negates the set. In Ruby, && intersects two sets, so this class matches a lowercase letter that is not a vowel.',
  },
  {
    title: 'Anchors',
    source: '\\A\\bfoo\\b',
    flags: '',
    text: 'An anchor matches a position, not a character. \\A is the start of the string, \\z is the end of the string, and \\b is the edge of a word. In Ruby, ^ and $ match at every line, so use \\A and \\z to check a whole string.',
  },
  {
    title: 'Groups',
    source: '(?<year>\\d{4})-(?:\\d\\d)',
    flags: '',
    text: 'A group wraps part of the pattern. A named group (?<year>…) captures its text under a name. A group that starts with (?: groups the pattern without capturing.',
  },
  {
    title: 'Lookaround',
    source: '(?<=\\$)\\d+(?!\\.\\d)',
    flags: '',
    text: 'A lookaround checks the text before or after the current position and does not consume it. (?=…) and (?<=…) must match. (?!…) and (?<!…) must not match. This pattern matches the digits after a dollar sign, but not a number with decimals, so it matches the 12 in $12 and nothing in $1.5.',
  },
  {
    title: 'Alternation',
    source: 'a|b|c',
    flags: '',
    text: 'A | gives a choice. The diagram fans out into one path for each option, and the match follows the first option that works.',
  },
  {
    title: 'Quantifiers',
    source: 'a*b+c?d{2,3}',
    flags: '',
    text: 'A quantifier repeats the item before it. * is zero or more, + is one or more, ? is zero or one, and {2,3} is two to three times. By default a quantifier takes as much text as it can.',
  },
  {
    title: 'Lazy quantifiers',
    source: 'a*?',
    flags: '',
    text: 'A ? after a quantifier makes it lazy. It takes as little text as it can and grows only when the rest of the pattern fails.',
  },
  {
    title: 'Possessive quantifiers',
    source: 'a++b*+c?+',
    flags: '',
    text: 'A + after a quantifier makes it possessive. It takes all it can and never gives text back. A possessive quantifier cuts down backtracking, so it cannot itself cause a slow match. JavaScript has no possessive quantifiers.',
  },
  {
    title: 'Atomic groups',
    source: '(?>a+)b',
    flags: '',
    text: 'An atomic group (?>…) never gives back text once it matches. This is the group form of a possessive quantifier.',
  },
  {
    title: 'Hex digits',
    source: '\\h',
    flags: '',
    text: '\\h matches one hex digit: 0 to 9, a to f, or A to F. In JavaScript, \\h means the letter h.',
  },
  {
    title: 'Keep out with \\K',
    source: 'foo\\Kbar',
    flags: '',
    text: '\\K drops the text matched so far from the result. This pattern needs foobar in the string, but the match is only bar.',
  },
  {
    title: 'Line breaks',
    source: '\\R',
    flags: '',
    text: '\\R matches any line break. It matches the two characters \\r\\n as one break.',
  },
  {
    title: 'Search start',
    source: '\\G',
    flags: '',
    text: '\\G matches where the search began. In a scan, that is the end of the previous match.',
  },
  {
    title: 'Conditionals',
    source: '(?<q>")?\\w+(?(<q>)")',
    flags: '',
    text: 'A conditional (?(<name>)yes|no) picks a path by whether a group matched. Here the closing quote is required only if the opening quote matched.',
  },
  {
    title: 'Subexpression calls',
    source: '(?<paren>\\((?:[^()]|\\g<paren>)*\\))',
    flags: '',
    text: '\\g<name> runs the pattern of a group again at this point. A group that calls itself matches nested text, such as balanced parentheses.',
  },
  {
    title: 'Inline flags',
    source: '(?i:a)b',
    flags: '',
    text: 'A group such as (?i:…) turns a flag on for the text inside it only. Here a matches A or a, and b matches only b.',
  },
  {
    title: 'ASCII and Unicode classes',
    source: '(?u)\\w+',
    flags: '',
    text: 'By default, \\d, \\w, and \\s match ASCII characters only, so \\w does not match é. The option (?u) makes them match Unicode characters until the end of its group. (?u:…) limits it to the text inside. In this pattern, \\w matches é. The u in the flags box is a different option and does not change these classes. \\h always matches ASCII only.',
  },
  {
    title: 'Unicode properties',
    source: '\\p{Alpha}+',
    flags: '',
    text: '\\p{…} matches a character by its Unicode property, such as Alpha for an alphabetic character.',
  },
];

export const ORIGINS_HTML = `
  <p>
    Ruby uses <a href="https://github.com/k-takata/onigmo">Onigmo</a> as its regular expression library. Onigmo is a
    fork of <a href="https://github.com/kkos/oniguruma">Oniguruma</a>. It added syntax from Perl 5.10, such as
    <code>\\K</code>, <code>\\R</code>, and conditionals. Ruby has used it as the default since version 2.0.
  </p>
  ${details(
    'Why is it called Oniguruma?',
    `<p>
      Oniguruma is written
      <a href="https://en.wikipedia.org/wiki/Oniguruma">鬼車</a>
      in Japanese. 鬼 means demon or ogre, and 車 means car or wheel (see
      <a href="https://jisho.org/search/%E9%AC%BC%E8%BB%8A">jisho</a>).
    </p>
    <p>
      The same characters, read きしゃ (kisha), name a nine-headed bird from Chinese legend. The
      <a href="https://ja.wikipedia.org/wiki/%E9%AC%BC%E8%BB%8A?oldid=39519532">Japanese article</a> calls it a
      strange bird. The <a href="https://en.wikipedia.org/wiki/Nine-headed_Bird?oldid=481256579">English article</a>
      links the nine-headed bird to early forms of the Chinese phoenix.
    </p>`,
  )}
`;
