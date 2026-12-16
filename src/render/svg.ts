import type { Seq } from '../parser/ast.ts';
import { escapeXml, layoutRoot } from './layout.ts';
import { layoutVertical } from './layout-vertical.ts';
import { CAPTURE_COLORS, COLORS } from './palette.ts';

const MARGIN = 12;
const END_RADIUS = 6;
const END_RAIL = 16;
const LEGEND_H = 18;
const LEGEND_CHAR_W = 6.5;
const FLAG_NAMES = [
  ['i', 'ignore case'],
  ['m', 'dot matches newline'],
  ['x', 'extended'],
  ['n', 'no encoding'],
  ['u', 'UTF-8 encoding'],
] as const;

const C = COLORS;
const STYLE = `
  .bg { fill: ${C.background}; }
  .rail { fill: none; stroke: ${C.rail}; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .terminal { fill: ${C.terminal}; }
  .node { stroke-width: 1.5; }
  .node.literal { fill: ${C.literal.fill}; stroke: ${C.literal.stroke}; }
  .node.escape { fill: ${C.escape.fill}; stroke: ${C.escape.stroke}; }
  .node.class { fill: ${C.class.fill}; stroke: ${C.class.stroke}; }
  .node.anchor { fill: ${C.anchor.fill}; stroke: ${C.anchor.stroke}; }
  .node.charset { fill: ${C.range.fill}; stroke: ${C.range.stroke}; }
  .label { font: 13px ui-monospace, Menlo, monospace; text-anchor: middle; fill: ${C.literal.text}; }
  .label.escape { fill: ${C.escape.text}; }
  .label.class { fill: ${C.class.text}; }
  .label.anchor { fill: ${C.anchor.text}; }
  .caption { font: 11px ui-sans-serif, system-ui, sans-serif; fill: ${C.caption}; text-anchor: middle; }
  .caption.legend { text-anchor: start; }
  .caption.start { text-anchor: start; fill: ${C.group.caption}; }
  .caption.assertion { fill: ${C.assertion.caption}; }
  .caption.charset { fill: ${C.oneOf.caption}; }
  .caption.negated { fill: ${C.noneOf.caption}; }
  .frame { fill: none; stroke: ${C.group.stroke}; stroke-width: 1.5; stroke-dasharray: 5 3; pointer-events: visible; }
${CAPTURE_COLORS.map(
  (color, index) => `  .frame.capture-${index} { stroke: ${color.stroke}; }
  .caption.capture-${index} { fill: ${color.caption}; }`,
).join('\n')}
  .frame.assertion { stroke: ${C.assertion.stroke}; }
  .frame.charset { stroke: ${C.oneOf.stroke}; stroke-dasharray: none; fill: ${C.oneOf.fill}; }
  .frame.negated { stroke: ${C.noneOf.stroke}; fill: ${C.noneOf.fill}; }
  .hot > .node, .hot > .frame { stroke-width: 3.5; }
  .hot > .rail { stroke-width: 3.5; }
  .hot > .node.anchor { stroke: ${C.anchor.lit}; }
  g.hot:not([data-repeat]):not(:has(> .node, > .frame)) { filter: drop-shadow(0 0 3px ${C.terminal}); }
  @media (forced-colors: active) { .hot > .node, .hot > .node.anchor, .hot > .frame, .hot > .rail { stroke: Highlight; } }
`;

/** The name that a screen reader reads for the whole diagram. */
export const diagramLabel = (source: string, flags: string): string => `Diagram of /${source}/${flags}`;

// role="img" hides the labels and titles inside the diagram, which would repeat each other when read.
const openSvg = (width: number, height: number, label: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"` +
  (label ? ` role="img" aria-label="${escapeXml(label)}"` : '') +
  '>';

function renderVerticalSvg(root: Seq, flags: string, label: string): string {
  const box = layoutVertical(root);
  const names = FLAG_NAMES.filter(([flag]) => flags.includes(flag)).map(([, name]) => name);
  const legend = names.length ? `Flags: ${names.join(', ')}` : '';
  const legendH = legend ? LEGEND_H : 0;
  const width = Math.max(box.w + 2 * MARGIN, 2 * MARGIN + legend.length * LEGEND_CHAR_W);
  const boxX = (width - box.w) / 2;
  const x = boxX + box.cx;
  const startY = legendH + MARGIN + END_RADIUS;
  const boxY = startY + END_RADIUS + END_RAIL;
  const endY = boxY + box.h + END_RAIL + END_RADIUS;
  const height = endY + END_RADIUS + MARGIN;
  return (
    openSvg(width, height, label) +
    `<style>${STYLE}</style>` +
    `<rect class="bg" width="${width}" height="${height}"/>` +
    (legend ? `<text class="caption legend" x="${MARGIN}" y="${MARGIN + 6}">${legend}</text>` : '') +
    `<circle class="terminal" cx="${x}" cy="${startY}" r="${END_RADIUS}"/>` +
    `<path class="rail" d="M${x} ${startY}V${boxY}"/>` +
    `<g transform="translate(${boxX} ${boxY})">${box.svg}</g>` +
    `<path class="rail" d="M${x} ${boxY + box.h}V${endY}"/>` +
    `<circle class="terminal" cx="${x}" cy="${endY}" r="${END_RADIUS}"/>` +
    `</svg>`
  );
}

export function renderSvg(root: Seq, flags = '', vertical = false, label = ''): string {
  if (vertical) return renderVerticalSvg(root, flags, label);
  const box = layoutRoot(root);
  const startX = MARGIN + END_RADIUS;
  const boxX = startX + END_RADIUS + END_RAIL;
  const endX = boxX + box.w + END_RAIL + END_RADIUS;
  const names = FLAG_NAMES.filter(([flag]) => flags.includes(flag)).map(([, name]) => name);
  const legend = names.length ? `Flags: ${names.join(', ')}` : '';
  const legendH = legend ? LEGEND_H : 0;
  const width = Math.max(endX + END_RADIUS + MARGIN, 2 * MARGIN + legend.length * LEGEND_CHAR_W);
  const height = legendH + box.h + 2 * MARGIN;
  const y = legendH + MARGIN + box.mid;
  return (
    openSvg(width, height, label) +
    `<style>${STYLE}</style>` +
    `<rect class="bg" width="${width}" height="${height}"/>` +
    (legend ? `<text class="caption legend" x="${MARGIN}" y="${MARGIN + 6}">${legend}</text>` : '') +
    `<circle class="terminal" cx="${startX}" cy="${y}" r="${END_RADIUS}"/>` +
    `<path class="rail" d="M${startX} ${y}H${boxX}"/>` +
    `<g transform="translate(${boxX} ${legendH + MARGIN})">${box.svg}</g>` +
    `<path class="rail" d="M${boxX + box.w} ${y}H${endX}"/>` +
    `<circle class="terminal" cx="${endX}" cy="${y}" r="${END_RADIUS}"/>` +
    `</svg>`
  );
}
