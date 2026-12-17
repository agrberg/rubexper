import { describe, expect, it } from 'vitest';
import corpus from '../../spec/corpus.txt?raw';
import corpusX from '../../spec/corpus_x.txt?raw';
import type { Seq } from '../parser/ast.ts';
import { parse } from '../parser/parser.ts';
import { diagramLabel, renderSvg } from './svg.ts';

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

describe('renderSvg top to bottom', () => {
  const size = (svg: string) => /viewBox="0 0 (\S+) (\S+)"/.exec(svg)!.slice(1).map(Number) as [number, number];
  const labels = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((match) => match[1]).sort();
  const lines = (text: string) => text.split('\n').filter(Boolean);

  it.each(PATTERNS)('draws %s', (source) => {
    expect(renderSvg(parse(source), '', true)).toMatchSnapshot();
  });

  it('draws a long sequence taller than wide, where left to right draws it wider than tall', () => {
    const source = '\\d\\w\\s\\d\\w\\s\\d\\w\\s';
    const [acrossW, acrossH] = size(renderSvg(parse(source), '', false));
    const [downW, downH] = size(renderSvg(parse(source), '', true));
    expect(acrossW).toBeGreaterThan(acrossH);
    expect(downH).toBeGreaterThan(downW);
  });

  it('keeps left to right as the default', () => {
    expect(renderSvg(parse('a|b+'))).toBe(renderSvg(parse('a|b+'), '', false));
    expect(renderSvg(parse('a|b+'))).not.toBe(renderSvg(parse('a|b+'), '', true));
  });

  it('draws every label that left to right draws, for every pattern in the conformance corpus', () => {
    for (const [text, flags] of [
      [corpus, ''],
      [corpusX, 'x'],
    ] as const) {
      for (const source of lines(text)) {
        const root = parse(source, flags);
        expect(labels(renderSvg(root, flags, true)), source).toEqual(labels(renderSvg(root, flags, false)));
      }
    }
  });

  it('points a greedy loop right and a lazy bypass left', () => {
    const RIGHT_ARROW = 'l-5 -5m5 5l-5 5';
    const LEFT_ARROW = 'l5 -5m-5 5l5 5';
    const greedy = renderSvg(parse('a+'), '', true);
    expect(greedy).toContain(RIGHT_ARROW);
    expect(greedy).not.toContain(LEFT_ARROW);
    const lazy = renderSvg(parse('a*?'), '', true);
    expect(lazy).toContain(LEFT_ARROW);
    expect(lazy).not.toContain(RIGHT_ARROW);
    expect(renderSvg(parse('a?'), '', true)).not.toMatch(/class="rail arrow"/);
  });
});

describe('source ranges on boxes', () => {
  const ranges = (svg: string) => [...svg.matchAll(/data-src="([^"]*)"/g)].map((match) => match[1]).sort();

  it('draws one box with the range of a whole run of literals', () => {
    expect(ranges(renderSvg(parse('abc')))).toEqual(['0-3']);
  });

  it('gives a quantified atom a box for the atom and a box for the quantifier characters', () => {
    expect(ranges(renderSvg(parse('a+b')))).toEqual(['0-1', '1-2', '2-3']);
    expect(ranges(renderSvg(parse('a{2,3}+')))).toEqual(['0-1', '1-6', '6-7']);
  });

  it('marks only the boxes of quantifiers as repeats, in both layouts', () => {
    const repeats = (svg: string) => [...svg.matchAll(/<g data-src="([^"]*)" data-repeat>/g)].map((match) => match[1]);
    for (const vertical of [false, true]) {
      expect(repeats(renderSvg(parse('a+b*'), '', vertical))).toEqual(['1-2', '3-4']);
      expect(repeats(renderSvg(parse('a{2,3}+'), '', vertical))).toEqual(['6-7', '1-6']);
      expect(repeats(renderSvg(parse('(a)|b'), '', vertical))).toEqual([]);
    }
  });

  it('ends a merged run of literals where a different node starts', () => {
    expect(ranges(renderSvg(parse('ab\\dcd')))).toEqual(['0-2', '2-4', '4-6']);
  });

  it('puts the same ranges on both layouts, for every pattern in the conformance corpus', () => {
    for (const [text, flags] of [
      [corpus, ''],
      [corpusX, 'x'],
    ] as const) {
      for (const source of text.split('\n').filter(Boolean)) {
        const root = parse(source, flags);
        expect(ranges(renderSvg(root, flags, true)), source).toEqual(ranges(renderSvg(root, flags, false)));
      }
    }
  });

  it('gives a comment, which draws nothing, no range', () => {
    expect(ranges(renderSvg(parse('a # note', 'x'), 'x'))).toEqual(['0-1']);
  });

  it('gives a tree that the parser did not build no range', () => {
    const tree: Seq = { k: 'seq', c: [{ k: 'lit', s: 'a' }] };
    expect(ranges(renderSvg(tree))).toEqual([]);
    expect(ranges(renderSvg(tree, '', true))).toEqual([]);
  });
});

describe('lit box style', () => {
  it('changes the color of a lit anchor, whose fill and stroke are the same color', () => {
    const svg = renderSvg(parse('^'));
    expect(svg).toMatch(/\.hot > \.node\.anchor \{ stroke: #fda5d5; \}/);
  });
});

describe('name of the diagram', () => {
  it('gives the root a role and a name, so that a screen reader reads one name and not every label and title', () => {
    for (const vertical of [false, true]) {
      const svg = renderSvg(parse('a'), '', vertical, 'Diagram of /a/');
      expect(svg).toMatch(/^<svg [^>]*role="img" aria-label="Diagram of \/a\/"/);
    }
  });

  it('escapes the quotes of a pattern in the name', () => {
    const svg = renderSvg(parse('"a"'), '', false, diagramLabel('"a"', ''));
    expect(svg).toContain('aria-label="Diagram of /&#34;a&#34;/"');
  });

  it('adds no role and no name when it has no label', () => {
    for (const vertical of [false, true]) {
      expect(renderSvg(parse('a'), '', vertical)).not.toMatch(/role=|aria-label/);
    }
  });

  it('writes the flags after the pattern', () => {
    expect(diagramLabel('a+', 'ix')).toBe('Diagram of /a+/ix');
  });
});

describe('titles on boxes', () => {
  const titles = (svg: string) => [...svg.matchAll(/<title>([^<]*)<\/title>/g)].map((match) => match[1]).sort();
  const groupCount = (svg: string) => (svg.match(/data-src="/g) ?? []).length;

  it('explains a box in a title inside its group', () => {
    expect(renderSvg(parse('abc'))).toContain('<g data-src="0-3"><title>the text “abc”</title>');
  });

  it('numbers a group that captures in its title', () => {
    expect(titles(renderSvg(parse('(?<year>\\d{4})-(a)')))).toContain(
      'group “year” #1: captures the text that it matches',
    );
  });

  it('mentions Unicode in the title of a class only when the pattern turns on (?u), in both layouts', () => {
    for (const vertical of [false, true]) {
      expect(titles(renderSvg(parse('\\d'), '', vertical))).toEqual(['digit: 0-9']);
      expect(titles(renderSvg(parse('(?u)\\d'), '', vertical))).toContain(
        'digit: 0-9, or any Unicode digit while (?u) is on',
      );
    }
  });

  it('escapes markup in a title', () => {
    expect(titles(renderSvg(parse('a<b&c')))).toEqual(['the text “a&#60;b&#38;c”']);
  });

  it('gives every box with a range one title, and the same titles to both layouts, for every pattern in the conformance corpus', () => {
    for (const [text, flags] of [
      [corpus, ''],
      [corpusX, 'x'],
    ] as const) {
      for (const source of text.split('\n').filter(Boolean)) {
        const root = parse(source, flags);
        const across = renderSvg(root, flags, false);
        expect(titles(across), source).toHaveLength(groupCount(across));
        expect(
          titles(across).every((title) => title !== ''),
          source,
        ).toBe(true);
        expect(titles(renderSvg(root, flags, true)), source).toEqual(titles(across));
      }
    }
  });

  it('gives a tree that the parser did not build, and a comment, no title', () => {
    expect(titles(renderSvg({ k: 'seq', c: [{ k: 'lit', s: 'a' }] }))).toEqual([]);
    expect(titles(renderSvg(parse('# note', 'x'), 'x'))).toEqual([]);
  });
});
