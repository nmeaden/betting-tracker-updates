// The Android app's charts (ui/ChartCanvas.kt), drawn as SVG.
import { axisDate, dayNumber, niceTicks, percent } from './domain.js';
import { h } from './ui.js';

const HEIGHT = 240;
const LINE = 16;
const measurer = document.createElement('canvas').getContext('2d');
function textWidth(text) {
  measurer.font = '13px Barlow';
  return measurer.measureText(text).width;
}

function plotFor(width, ticks, format) {
  const labels = ticks.map(format);
  const left = Math.max(...labels.map(textWidth)) + 8;
  const right = width - 8;
  const top = LINE / 2 + 2;
  const bottom = HEIGHT - LINE - 8;
  return { labels, ticks, left, right, top, bottom, width, y: (v) => bottom - ((v - ticks[0]) / (ticks.at(-1) - ticks[0])) * (bottom - top) };
}

const axes = (plot) => plot.ticks.map((tick, i) => {
  const y = plot.y(tick);
  return [
    h('line', { x1: plot.left, x2: plot.right, y1: y, y2: y, class: tick === 0 ? 'zero' : 'grid' }),
    h('text', { x: plot.left - 8, y: y + 4.5, 'text-anchor': 'end' }, plot.labels[i]),
  ];
});

/** First and last date under the plot, and the middle one when there is room. */
function dates(plot, marks) {
  const withYear = marks[0].date.slice(0, 4) !== marks.at(-1).date.slice(0, 4);
  const placed = [];
  return [...new Set([marks[0], marks.at(-1), marks[Math.floor(marks.length / 2)]])].map(({ x, date }) => {
    const label = axisDate(date, withYear);
    const width = textWidth(label);
    const start = Math.min(Math.max(x - width / 2, plot.left), plot.width - width);
    if (placed.some(([a, b]) => start < b + 12 && start + width > a - 12)) return null;
    placed.push([start, start + width]);
    return h('text', { x: start, y: HEIGHT - 4 }, label);
  });
}

/** Tapping or dragging picks the nearest point. Up and down still scrolls the page. */
function interactive(plot, description, positions, onSelect, ...children) {
  const svg = h('svg', { viewBox: `0 0 ${plot.width} ${HEIGHT}`, height: HEIGHT, class: 'chart', role: 'img', 'aria-label': description }, ...children);
  const pick = (event) => {
    const box = svg.getBoundingClientRect();
    const x = ((event.clientX - box.left) * plot.width) / box.width;
    onSelect(positions.reduce((best, p, i) => (Math.abs(p - x) < Math.abs(positions[best] - x) ? i : best), 0));
  };
  svg.addEventListener('click', pick);
  svg.addEventListener('pointermove', (event) => { if (event.buttons) pick(event); });
  return svg;
}

export function lineChart(width, points, format, selected, onSelect, description, { reference = null, fixed = false } = {}) {
  const values = points.map((p) => p.value);
  // A running total starts from zero on the day before the first point.
  const ticks = fixed ? niceTicks(0, 100) : niceTicks(Math.min(...values), Math.max(...values));
  const plot = plotFor(width, ticks, format);
  const firstDay = dayNumber(points[0].date) - (fixed ? 0 : 1);
  const days = Math.max(1, dayNumber(points.at(-1).date) - firstDay);
  const xs = points.map((p) => (points.length === 1 && fixed ? (plot.left + plot.right) / 2 : plot.left + ((dayNumber(p.date) - firstDay) / days) * (plot.right - plot.left)));
  const path = [...(fixed ? [] : [[plot.left, plot.y(0)]]), ...points.map((p, i) => [xs[i], plot.y(p.value)])];
  const at = selected ?? points.length - 1;
  return interactive(plot, description, xs, onSelect,
    axes(plot), dates(plot, points.map((p, i) => ({ x: xs[i], date: p.date }))),
    reference != null && h('line', { x1: plot.left, x2: plot.right, y1: plot.y(reference), y2: plot.y(reference), class: 'reference' }),
    h('path', { d: `M${path.map((xy) => xy.join(',')).join('L')}`, class: 'series' }),
    selected != null && h('line', { x1: xs[at], x2: xs[at], y1: plot.top, y2: plot.bottom, class: 'zero' }),
    h('circle', { cx: xs[at], cy: plot.y(points[at].value), r: 5, class: 'marker' }));
}

/** Yellow above the line and coral below it. */
export function barChart(width, points, format, selected, onSelect, description) {
  const values = points.map((p) => p.value);
  const plot = plotFor(width, niceTicks(Math.min(...values), Math.max(...values)), format);
  const slot = (plot.right - plot.left) / points.length;
  const bar = Math.min(slot - Math.min(2, slot * 0.25), 24);
  const xs = points.map((_, i) => plot.left + (i + 0.5) * slot);
  const zero = plot.y(0);
  return interactive(plot, description, xs, onSelect, axes(plot), dates(plot, points.map((p, i) => ({ x: xs[i], date: p.date }))),
    points.map((p, i) => {
      const y = plot.y(p.value);
      const r = Math.min(4, bar / 2, Math.abs(y - zero));
      const inward = p.value >= 0 ? r : -r;
      const [l, right] = [xs[i] - bar / 2, xs[i] + bar / 2];
      return h('path', {
        d: `M${l},${zero}V${y + inward}Q${l},${y} ${l + r},${y}H${right - r}Q${right},${y} ${right},${y + inward}V${zero}Z`,
        class: p.value >= 0 ? 'up' : 'down', opacity: selected == null || selected === i ? 1 : 0.4,
      });
    }));
}

export const legBars = (groups) => groups.map((g) => h('div', { class: 'leg-bar' },
  h('div', { class: 'spread' }, h('span', {}, g.name), h('span', {}, h('span', { class: 'small' }, `${g.won} of ${g.total} won  `), h('strong', {}, percent(g.rate)))),
  h('div', { class: 'track' }, h('div', { style: `width:${g.rate * 100}%` }))));
