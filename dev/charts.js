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

const diamond = (x, y, r, kind) => h('path', { d: `M${x},${y - r}L${x + r},${y}L${x},${y + r}L${x - r},${y}Z`, class: `blip ${kind}` });

/** The latest bets in order: a dot for one inside the rules, a diamond for one outside. */
export function rulesStrip(width, kinds, description = '') {
  const room = Math.floor(width / 14);
  const slot = width / room;
  return h('svg', { viewBox: `0 0 ${width} 44`, height: 44, class: 'chart still', role: 'img', 'aria-label': description },
    kinds.slice(-room).map((kind, i) => (kind === 'inside' ? h('circle', { cx: (i + 0.5) * slot, cy: 22, r: 3.5, class: 'inside' }) : diamond((i + 0.5) * slot, 22, 5.5, kind))));
}

/** A diamond on each day with a bet outside the rules: hollow, or filled when it came after a loss. `blip` gives 'outside', 'after' or null for a point. */
const blips = (points, blip, spot) => blip && points.map((p, i) => {
  const kind = blip(p);
  const [x, y] = spot(p, i);
  return kind && diamond(x, y, 8, kind);
});

/** First and last date under the plot, and the middle one when there is room. */
function dates(plot, marks, middle = marks[Math.floor(marks.length / 2)]) {
  const withYear = marks[0].date.slice(0, 4) !== marks.at(-1).date.slice(0, 4);
  const placed = [];
  return [...new Set([marks[0], marks.at(-1), middle])].map(({ x, date }) => {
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

export function lineChart(width, points, format, selected, onSelect, description, { reference = null, fixed = false, blip = null } = {}) {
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
    h('circle', { cx: xs[at], cy: plot.y(points[at].value), r: 5, class: 'marker' }),
    blips(points, blip, (p, i) => [xs[i], plot.y(p.value)]));
}

/** Above the line for up, and below it for down. */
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

/** Profit so far, then a fan of where it could go. Points from `now` on carry `outer` and `inner` ranges. `goal` is a line to reach, with the day it's forecast for if there is one. */
export function fanChart(width, points, now, format, selected, onSelect, description, goal = null, blip = null) {
  const values = [goal?.value ?? 0, ...points.flatMap((p) => [p.value, p.odds ?? p.value, ...(p.outer ?? [])])];
  const plot = plotFor(width, niceTicks(Math.min(...values), Math.max(...values)), format);
  const first = dayNumber(points[0].date);
  const xOf = (date) => plot.left + ((dayNumber(date) - first) / (dayNumber(points.at(-1).date) - first)) * (plot.right - plot.left);
  const xs = points.map((p) => xOf(p.date));
  const line = (list) => `M${list.map((xy) => xy.join(',')).join('L')}`;
  const spot = (p, i) => [xs[i], plot.y(p.value)];
  const ahead = points.map((p, i) => ({ ...p, x: xs[i] })).slice(now);
  const band = (key) => `${line([...ahead.map((p) => [p.x, plot.y(p[key][1])]), ...ahead.map((p) => [p.x, plot.y(p[key][0])]).reverse()])}Z`;
  const marks = points.map((p, i) => ({ x: xs[i], date: p.date }));
  const at = selected ?? now;
  return interactive(plot, description, xs, onSelect,
    axes(plot), dates(plot, marks, marks[now]),
    h('path', { d: band('outer'), class: 'fan' }), h('path', { d: band('inner'), class: 'fan' }),
    h('line', { x1: xs[now], x2: xs[now], y1: plot.top, y2: plot.bottom, class: 'grid' }),
    goal && [h('line', { x1: plot.left, x2: plot.right, y1: plot.y(goal.value), y2: plot.y(goal.value), class: 'goal' }), h('text', { x: plot.left + 6, y: plot.y(goal.value) - 6, class: 'goal-name' }, goal.label)],
    h('path', { d: line(points.slice(0, now + 1).map(spot)), class: 'series' }),
    h('path', { d: line(ahead.map((p) => [p.x, plot.y(p.odds)])), class: 'odds' }),
    h('path', { d: line(ahead.map((p) => [p.x, plot.y(p.value)])), class: 'middle' }),
    goal?.date && h('circle', { cx: xOf(goal.date), cy: plot.y(goal.value), r: 6, class: 'goal-day' }),
    selected != null && h('line', { x1: xs[at], x2: xs[at], y1: plot.top, y2: plot.bottom, class: 'zero' }),
    h('circle', { cx: xs[at], cy: plot.y(points[at].value), r: 5, class: at > now ? 'marker ahead' : 'marker' }),
    blips(points.slice(0, now + 1), blip, spot));
}

/** One bar for each number of wins, as tall as it is likely. */
export function outcomeChart(width, outcomes, selected, onSelect, description) {
  const [height, top, bottom] = [150, 22, 126];
  const slot = width / outcomes.length;
  const bar = Math.min(slot - Math.min(2, slot * 0.25), 24);
  const xs = outcomes.map((_, i) => (i + 0.5) * slot);
  const most = Math.max(...outcomes.map((o) => o.chance));
  // Every label when they fit, otherwise every second or fifth and so on.
  const every = [1, 2, 5, 10, 20, 50, 100].find((n) => n * slot >= 24) ?? 100;
  const best = outcomes.findIndex((o) => o.chance === most);
  const svg = interactive({ width }, description, xs, onSelect,
    h('line', { x1: 0, x2: width, y1: bottom, y2: bottom, class: 'zero' }),
    outcomes.map((o, i) => {
      const y = bottom - (o.chance / most) * (bottom - top);
      const r = Math.min(4, bar / 2, bottom - y);
      const [l, right] = [xs[i] - bar / 2, xs[i] + bar / 2];
      return [
        h('path', { d: `M${l},${bottom}V${y + r}Q${l},${y} ${l + r},${y}H${right - r}Q${right},${y} ${right},${y + r}V${bottom}Z`, class: o.profitPence > 0 ? 'up' : 'down', opacity: selected == null || selected === i ? 1 : 0.4 }),
        o.wins % every === 0 && h('text', { x: xs[i], y: height - 6, 'text-anchor': 'middle' }, String(o.wins)),
        i === (selected ?? best) && h('text', { x: Math.min(width - 16, Math.max(16, xs[i])), y: y - 6, 'text-anchor': 'middle' }, percent(o.chance)),
      ];
    }));
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('height', height);
  return svg;
}

/** Each result in order: wins stand above the line and losses hang below it. */
export function resultStrip(width, results, description, room = Math.max(results.length, 15)) {
  const slot = width / room;
  const bar = Math.min(slot - 2, 24);
  return h('svg', { viewBox: `0 0 ${width} 44`, height: 44, class: 'chart still', role: 'img', 'aria-label': description },
    h('line', { x1: 0, x2: width, y1: 22, y2: 22, class: 'zero' }),
    results.map((r, i) => h('path', { d: `M${i * slot + 1},${r.won ? 3 : 24}h${bar}v17h${-bar}Z`, class: r.won ? 'up' : 'down' })));
}

// ---- The small pictures on the Report's tiles. They have no axes, because the tile's words give the answer. ----

const SMALL = 44;
const smallSvg = (width, ...children) => h('svg', { viewBox: `0 0 ${width} ${SMALL}`, height: SMALL, class: 'chart still' }, ...children);
const scaled = (values) => {
  const [low, high] = [Math.min(0, ...values), Math.max(0, ...values)];
  return (v) => SMALL - 5 - ((v - low) / (high - low || 1)) * (SMALL - 10);
};

export function miniLine(width, values) {
  const y = scaled(values);
  const x = (i) => ((i + 1) / values.length) * (width - 6);
  return smallSvg(width, h('line', { x1: 0, x2: width, y1: y(0), y2: y(0), class: 'grid' }),
    h('path', { d: `M0,${y(0)}${values.map((v, i) => `L${x(i)},${y(v)}`).join('')}`, class: 'series' }), h('circle', { cx: x(values.length - 1), cy: y(values.at(-1)), r: 4, class: 'marker' }));
}

/** The past takes the left half and the range ahead takes the right. */
export function miniFan(width, past, ranges) {
  const y = scaled([...past, ...ranges.flat()]);
  const middle = width / 2;
  const before = (i) => (past.length === 1 ? middle : (i / (past.length - 1)) * middle);
  const after = (i) => middle + (i / (ranges.length - 1)) * middle;
  return smallSvg(width, h('line', { x1: 0, x2: width, y1: y(0), y2: y(0), class: 'grid' }),
    h('path', { d: `M${[...ranges.map((r, i) => [after(i), y(r[1])]), ...ranges.map((r, i) => [after(i), y(r[0])]).reverse()].map((xy) => xy.join(',')).join('L')}Z`, class: 'fan solo' }),
    h('path', { d: `M${past.map((v, i) => `${before(i)},${y(v)}`).join('L')}`, class: 'series' }), h('circle', { cx: middle, cy: y(past.at(-1)), r: 4, class: 'marker' }));
}

/** Rates as bars across. With `against`, the second is what the first is measured by, so it's neutral. */
export function miniBars(width, rates, against = false) {
  const slot = SMALL / Math.max(rates.length, 3);
  const top = (SMALL - slot * rates.length) / 2;
  return smallSvg(width, rates.map((rate, i) => [
    h('path', { d: `M0,${top + slot * i + 2}h${width}v${slot - 5}H0Z`, class: 'empty-bar' }),
    h('path', { d: `M0,${top + slot * i + 2}h${Math.max(2, rate * width)}v${slot - 5}H0Z`, class: against && i === 1 ? 'neutral' : 'up' }),
  ]));
}

export const legBars = (groups) => groups.map((g) => h('div', { class: 'leg-bar' },
  h('div', { class: 'spread' }, h('span', {}, g.name), h('span', {}, h('span', { class: 'small' }, `${g.won} of ${g.total} won  `), h('strong', {}, percent(g.rate)))),
  h('div', { class: 'track' }, h('div', { style: `width:${g.rate * 100}%` }))));
