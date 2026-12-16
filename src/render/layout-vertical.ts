import type { Node, Seq } from '../parser/ast.ts';
import { groupLabel, leafLabel, quantifierLabel } from './labels.ts';
import {
  ARROW,
  CURVE,
  FORK,
  GAP,
  LABEL_H,
  PAD,
  containsNamedGroup,
  escapeXml,
  leaf,
  mergeLiterals,
  setFrameClass,
  sourceGroup,
  textWidth,
} from './layout.ts';
import { COLORS, captureIndex } from './palette.ts';

/** A drawn fragment in a top-to-bottom flow. `cx` is the x of the rail that enters at the top and leaves at the bottom. */
export interface VBox {
  w: number;
  h: number;
  cx: number;
  svg: string;
}

const at = (box: VBox, x: number, y: number): string => `<g transform="translate(${x} ${y})">${box.svg}</g>`;
const vrail = (x: number, y1: number, y2: number): string =>
  y1 === y2 ? '' : `<path class="rail" d="M${x} ${y1}V${y2}"/>`;
const vfork = (x1: number, y1: number, x2: number, y2: number): string => {
  const dx = x2 - x1;
  if (dx === 0) return vrail(x1, y1, y2);
  const sign = Math.sign(dx);
  const r = Math.min(CURVE, Math.abs(dx) / 2, (y2 - y1) / 2);
  return `<path class="rail" d="M${x1} ${y1}q0 ${r} ${sign * r} ${r}h${dx - 2 * sign * r}q${sign * r} 0 ${sign * r} ${r}V${y2}"/>`;
};
const arrow = (x: number, y: number, pointing: 'left' | 'right'): string => {
  const dx = pointing === 'right' ? -ARROW : ARROW;
  return `<path class="rail arrow" d="M${x} ${y}l${dx} ${-ARROW}m${-dx} ${ARROW}l${dx} ${ARROW}"/>`;
};
// A rail can cross a caption, so the caption gets a background-colored halo.
const haloCaption = (label: string, x: number, y: number, cls: string): string =>
  `<text class="${cls}" x="${x}" y="${y}" stroke="${COLORS.background}" stroke-width="5" paint-order="stroke">${escapeXml(label)}</text>`;

class VLayout {
  private captures = 0;
  private readonly namedGroups: boolean;

  constructor(root: Seq) {
    this.namedGroups = containsNamedGroup(root);
  }

  seq(items: Node[]): VBox {
    const boxes = mergeLiterals(items).map((item) => this.node(item));
    if (boxes.length === 0) return emptyBox();
    const cx = Math.max(...boxes.map((b) => b.cx));
    const right = Math.max(...boxes.map((b) => b.w - b.cx));
    let y = 0;
    let svg = '';
    boxes.forEach((box, i) => {
      if (i > 0) {
        svg += vrail(cx, y, y + GAP);
        y += GAP;
      }
      svg += at(box, cx - box.cx, y);
      y += box.h;
    });
    return { w: cx + right, h: y, cx, svg };
  }

  private node(node: Node): VBox {
    const box = this.draw(node);
    return { ...box, svg: sourceGroup(node, box.svg) };
  }

  private draw(node: Node): VBox {
    switch (node.k) {
      case 'seq':
        return this.seq(node.c);
      case 'alt':
        return this.alternation(node.c.map((branch) => this.seq(branch.c)));
      case 'q':
        return this.quantified(node);
      case 'group':
        return this.group(node);
      case 'set':
        return this.set(node);
      case 'cond':
        return node.t === 'open' ? this.conditional(node) : emptyBox();
      case 'lit':
      case 'esc':
        return vleaf(leafLabel(node), node.k === 'lit' ? 'literal' : 'escape');
      case 'comment':
        return emptyBox();
      default:
        return vleaf(leafLabel(node), node.k === 'anchor' ? 'anchor' : 'class');
    }
  }

  private alternation(branches: VBox[]): VBox {
    const innerH = Math.max(...branches.map((b) => b.h));
    const h = innerH + 2 * FORK;
    let x = 0;
    const lefts = branches.map((b) => {
      const left = x;
      x += b.w + 8;
      return left;
    });
    const xs = branches.map((b, i) => lefts[i]! + b.cx);
    const cx = xs[0]!;
    let svg = '';
    branches.forEach((b, i) => {
      svg += vfork(cx, 0, xs[i]!, FORK) + at(b, lefts[i]!, FORK) + vrail(xs[i]!, FORK + b.h, FORK + innerH);
      svg += vfork(xs[i]!, FORK + innerH, cx, h);
    });
    return { w: x - 8, h, cx, svg };
  }

  private quantified(node: Extract<Node, { k: 'q' }>): VBox {
    const inner = this.node(node.c[0]);
    const loops = node.max === null || node.max > 1;
    const skips = node.min === 0;
    const label = [quantifierLabel(node.min, node.max), node.mode === 'greedy' ? '' : node.mode]
      .filter(Boolean)
      .join(', ');
    if (!loops && !skips && !label) return inner;
    const padY = skips ? 2 * CURVE : loops ? CURVE : 0;
    const left = skips ? CURVE : 0;
    const contentW = left + inner.w + (loops ? CURVE : 0);
    const w = Math.max(contentW, textWidth(label) + 8);
    const innerX = (w - contentW) / 2 + left;
    const cx = innerX + inner.cx;
    const innerBottom = padY + inner.h;
    const boxH = innerBottom + padY;
    const labelH = label ? LABEL_H : 0;
    let svg = vrail(cx, 0, padY) + at(inner, innerX, padY) + vrail(cx, innerBottom, boxH + labelH);
    if (skips) {
      const run = Math.max(0, inner.cx - CURVE);
      const d = `M${cx} 0q0 ${CURVE} ${-CURVE} ${CURVE}h${-run}q${-CURVE} 0 ${-CURVE} ${CURVE}V${innerBottom}q0 ${CURVE} ${CURVE} ${CURVE}h${run}q${CURVE} 0 ${CURVE} ${CURVE}`;
      svg += `<path class="rail" d="${d}"/>`;
      if (node.mode === 'lazy') svg += arrow(cx - CURVE - ARROW, CURVE, 'left');
    }
    if (loops) {
      const run = Math.max(0, inner.w - inner.cx - CURVE);
      const d = `M${cx} ${padY}q0 ${-CURVE} ${CURVE} ${-CURVE}h${run}q${CURVE} 0 ${CURVE} ${CURVE}v${inner.h}q0 ${CURVE} ${-CURVE} ${CURVE}h${-run}q${-CURVE} 0 ${-CURVE} ${-CURVE}`;
      svg += `<path class="rail loop" d="${d}"/>`;
      if (node.mode !== 'lazy') svg += arrow(cx + CURVE + ARROW, innerBottom + CURVE, 'right');
    }
    if (label) svg += haloCaption(label, w / 2, boxH + 11, 'caption');
    return { w, h: boxH + labelH, cx, svg };
  }

  private group(node: Extract<Node, { k: 'group' }>): VBox {
    if (node.t === 'options_switch') return vleaf(groupLabel(node.t, node.s, null), 'anchor');
    let number: number | null = null;
    if (node.t === 'named' || (node.t === 'capture' && !this.namedGroups)) number = ++this.captures;
    const inner = this.seq(node.c);
    const label = groupLabel(node.t, node.s, number);
    if (!label) return inner;
    if (node.t.includes('look') || node.t === 'atomic') return framed(inner, label, 'frame assertion');
    return framed(inner, label, number === null ? 'frame' : `frame capture-${captureIndex(number - 1)}`);
  }

  private conditional(node: Extract<Node, { k: 'cond'; t: 'open' }>): VBox {
    const [condition, ...branches] = node.c;
    const subject = condition!.k === 'cond' && condition!.t === 'condition' ? condition!.s : '';
    const named = /^\((?:<(.*)>|'(.*)')\)$/.exec(subject);
    const label = `if group ${named ? `“${named[1] ?? named[2]}”` : subject.slice(1, -1)} matched`;
    const labels = ['then', 'else'];
    const parts = branches.map((branch, i) => framed(this.node(branch), labels[i]!, 'frame'));
    return framed(stack(parts), label, 'frame');
  }

  private set(node: Extract<Node, { k: 'set' }>): VBox {
    if (node.t === 'range') {
      const [from, to] = node.c;
      return vleaf(`${leafLabel(from!)} to ${leafLabel(to!)}`, 'charset');
    }
    const only = node.c[0];
    const isIntersection = node.c.length === 1 && only!.k === 'set' && only.t === 'intersection';
    if (isIntersection) {
      const parts = only.c.map((part) => this.set({ k: 'set', t: 'character', neg: false, c: (part as Seq).c }));
      return framed(stack(parts), `${node.neg ? 'Not in ' : 'In '}all of:`, setFrameClass(node.neg));
    }
    const items = node.c.map((item) => this.node(item));
    return framed(
      stack(items.length ? items : [emptyBox()]),
      node.neg ? 'None of:' : 'One of:',
      setFrameClass(node.neg),
    );
  }
}

function emptyBox(): VBox {
  return { w: 20, h: 20, cx: 10, svg: vrail(10, 0, 20) };
}

function vleaf(label: string, cls: string): VBox {
  const box = leaf(label, cls);
  return { w: box.w, h: box.h, cx: box.w / 2, svg: box.svg };
}

function stack(items: VBox[]): VBox {
  const w = Math.max(...items.map((b) => b.w));
  let y = 0;
  let svg = '';
  for (const item of items) {
    svg += at(item, (w - item.w) / 2, y);
    y += item.h + 4;
  }
  return { w, h: y - 4, cx: w / 2, svg };
}

function framed(inner: VBox, label: string, cls: string): VBox {
  const w = Math.max(inner.w + 2 * PAD, textWidth(label) + 12);
  const innerX = (w - inner.w) / 2;
  const innerY = LABEL_H + PAD;
  const h = innerY + inner.h + PAD;
  const cx = innerX + inner.cx;
  const svg =
    `<rect class="${cls}" y="${LABEL_H}" width="${w}" height="${h - LABEL_H}" rx="6"/>` +
    vrail(cx, 0, innerY) +
    at(inner, innerX, innerY) +
    vrail(cx, innerY + inner.h, h) +
    haloCaption(label, 6, 11, `caption start${cls.slice('frame'.length)}`);
  return { w, h, cx, svg };
}

export function layoutVertical(root: Seq): VBox {
  return new VLayout(root).seq(root.c);
}
