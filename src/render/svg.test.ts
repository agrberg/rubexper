import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parser.ts';
import { renderSvg } from './svg.ts';

const PATTERNS = [
  'abc',
  'a|b|c',
  '(a|b)c',
  'a*',
  'a+?',
  'a?',
  'a{2,4}',
  '(?>a++)',
  '(?<year>\\d{4})-(?<month>\\d{2})',
  '(?<=\\$)\\d+(?:\\.\\d\\d)?',
  '[^a-c&&[^b]]',
  '[[:alpha:]\\p{Han}]',
  '(a)(?(1)b|c)',
  '(?~ab)\\K\\G',
  '\\A[\\w+\\-.]+@[a-z\\d\\-]+(\\.[a-z\\d\\-]+)*\\.[a-z]+\\z',
];

describe('renderSvg', () => {
  it.each(PATTERNS)('draws %s', (source) => {
    expect(renderSvg(parse(source))).toMatchSnapshot();
  });

  it('escapes markup in labels', () => {
    const svg = renderSvg(parse('<b>&"\''));
    expect(svg).not.toContain('<b>');
    expect(svg).toContain('&#60;b&#62;');
  });

  it('draws different output for different patterns', () => {
    expect(renderSvg(parse('a'))).not.toBe(renderSvg(parse('b')));
  });

  it('gives the seventh capture group the first color again and a plain group none', () => {
    const frames = (source: string) => [...renderSvg(parse(source)).matchAll(/class="frame( capture-\d+)?"/g)];
    const seven = frames('(a)(b)(c)(d)(e)(f)(g)').map((frame) => frame[1]);
    expect(seven).toEqual([0, 1, 2, 3, 4, 5, 0].map((index) => ` capture-${index}`));
    expect(frames('(?:a)')).toEqual([]);
  });

  it('draws a loop only for repeats above one and a bypass only when zero is allowed', () => {
    expect(renderSvg(parse('a+'))).toContain('class="rail loop"');
    expect(renderSvg(parse('a?'))).not.toContain('class="rail loop"');
    expect(renderSvg(parse('a{1}'))).not.toContain('class="rail loop"');
    expect(renderSvg(parse('a'))).not.toContain('q10 0 10 -10');
    expect(renderSvg(parse('a?'))).toContain('q10 0 10 -10');
  });

  describe('flags legend', () => {
    const legend = (flags: string) => /Flags: ([^<]*)</.exec(renderSvg(parse('a'), flags))?.[1];

    it('names each flag in a fixed order', () => {
      expect(legend('i')).toBe('ignore case');
      expect(legend('xim')).toBe('ignore case, dot matches newline, extended');
      expect(legend('n')).toBe('no encoding');
      expect(legend('u')).toBe('UTF-8 encoding');
      expect(legend('unmix')).toBe('ignore case, dot matches newline, extended, no encoding, UTF-8 encoding');
    });

    it('lists a repeated flag once', () => {
      expect(legend('ii')).toBe('ignore case');
    });

    it('draws no legend without a known flag', () => {
      expect(legend('')).toBeUndefined();
      expect(legend('gz')).toBeUndefined();
      expect(renderSvg(parse('a'))).toBe(renderSvg(parse('a'), ''));
    });

    it('makes room above the diagram for the legend', () => {
      const height = (flags: string) => Number(/viewBox="0 0 \S+ (\S+)"/.exec(renderSvg(parse('a'), flags))![1]);
      expect(height('i')).toBeGreaterThan(height(''));
    });
  });

  describe('paths and arrows', () => {
    const DOWN_ARROW = 'l5 -5m-5 5l-5 -5';
    const UP_ARROW = 'l5 5m-5 -5l-5 5';
    const arrows = (source: string) => renderSvg(parse(source)).match(/class="rail arrow"/g)?.length ?? 0;

    it('leaves the line flat before it bends, so the loop has no sharp corner', () => {
      const svg = renderSvg(parse('a+'));
      expect(svg).toMatch(/class="rail loop" d="M[\d.]+ [\d.]+q-10 0 -10 10v/);
      expect(svg).not.toMatch(/ [VQ]\d/);
    });

    it('points a greedy or possessive loop down and draws no other arrow', () => {
      for (const source of ['a+', 'a*', 'a++']) {
        const svg = renderSvg(parse(source));
        expect(svg, source).toContain(DOWN_ARROW);
        expect(svg, source).not.toContain(UP_ARROW);
        expect(arrows(source), source).toBe(1);
      }
    });

    it('points a lazy bypass up and draws no loop arrow', () => {
      const svg = renderSvg(parse('a*?'));
      expect(svg).toContain(UP_ARROW);
      expect(svg).not.toContain(DOWN_ARROW);
      expect(arrows('a*?')).toBe(1);
    });

    it('draws no arrow when nothing marks a preference', () => {
      for (const source of ['a', 'a?', 'a{1}', 'a+?']) expect(arrows(source), source).toBe(0);
    });

    it('puts the bypass arrow only on a lazy bypass', () => {
      expect(arrows('a?')).toBe(0);
      expect(arrows('a??')).toBe(1);
    });

    it('forks alternatives with corner curves and no cubic curve', () => {
      const svg = renderSvg(parse('a|b'));
      expect(svg).toContain('q10 0 10 ');
      expect(svg).not.toMatch(/d="[^"]*C/);
    });

    it('uses one stroke width and round joins for all lines', () => {
      const svg = renderSvg(parse('a+'));
      expect(svg).toContain('stroke-linejoin: round');
      expect(svg).not.toContain('.loop {');
      expect(svg).not.toContain('<marker');
    });
  });
});
