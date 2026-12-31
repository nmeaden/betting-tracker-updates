// Small helpers for building the page. Text always goes in as text, never as HTML, so nothing typed or restored can run.
import { RESULTS } from './domain.js';

export function add(element, child) {
  if (child == null || child === false) return;
  if (Array.isArray(child)) child.forEach((c) => add(element, c));
  else element.append(child);
}

const SVG_TAGS = new Set(['svg', 'path', 'line', 'circle', 'text', 'g']);

export function h(tag, props = {}, ...children) {
  const isSvg = SVG_TAGS.has(tag);
  const element = isSvg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (!isSvg && (name === 'value' || name === 'checked')) element[name] = value;
    else element.setAttribute(name, value === true ? '' : value);
  }
  add(element, children);
  return element;
}

const ICONS = {
  chart: 'M3.5,18.49l6,-6.01 4,4L22,6.92l-1.41,-1.41 -7.09,7.97 -4,-4L2,16.99z',
  list: 'M3,13h2v-2H3v2zM3,17h2v-2H3v2zM3,9h2V7H3v2zM7,13h14v-2H7v2zM7,17h14v-2H7v2zM7,7v2h14V7H7z',
  report: 'M14,2H6c-1.1,0 -1.99,0.9 -1.99,2L4,20c0,1.1 0.89,2 1.99,2H18c1.1,0 2,-0.9 2,-2V8l-6,-6zM16,18H8v-2h8v2zM16,14H8v-2h8v2zM13,9V3.5L18.5,9H13z',
  more: 'M12,8c1.1,0 2,-0.9 2,-2s-0.9,-2 -2,-2 -2,0.9 -2,2 0.9,2 2,2zM12,10c-1.1,0 -2,0.9 -2,2s0.9,2 2,2 2,-0.9 2,-2 -0.9,-2 -2,-2zM12,16c-1.1,0 -2,0.9 -2,2s0.9,2 2,2 2,-0.9 2,-2 -0.9,-2 -2,-2z',
  back: 'M20,11H7.83l5.59,-5.59L12,4l-8,8 8,8 1.41,-1.41L7.83,13H20v-2z',
  filter: 'M10,18h4v-2h-4v2zM3,6v2h18V6H3zM6,13h12v-2H6v2z',
  delete: 'M6,19c0,1.1 0.9,2 2,2h8c1.1,0 2,-0.9 2,-2V7H6v12zM19,4h-3.5l-1,-1h-5l-1,1H5v2h14V4z',
};
export const icon = (name) => h('svg', { viewBox: '0 0 24 24', width: 24, height: 24, fill: 'currentColor', 'aria-hidden': 'true' }, h('path', { d: ICONS[name] }));

export const panel = (...children) => h('section', { class: 'panel' }, ...children);
export const heading = (text) => h('h2', {}, text);
export const small = (text) => h('p', { class: 'small' }, text);
export const spread = (...children) => h('div', { class: 'spread' }, ...children);
export const row = (...children) => h('div', { class: 'row' }, ...children);
export const empty = (title, detail) => h('div', { class: 'empty' }, heading(title), h('p', { class: 'muted' }, detail));

/** `key` lets the page put the keyboard focus back on the same button after it redraws. */
export const button = (label, onclick, { kind = 'outlined', key = label, ...props } = {}) =>
  h('button', { type: 'button', class: kind, 'data-key': key, onclick, ...props }, label);

const COLOURS = { WON: 'won', LOST: 'lost' };
/** The dot carries the colour and the word carries the meaning, so nothing depends on colour alone. */
export const dot = (status, label) => h('span', { class: `dot ${COLOURS[status] ?? ''}` }, label);

/** `options` is {value: label}. */
export function chips(title, options, isOn, onPick, { oneRow = false } = {}) {
  const entries = Object.entries(options);
  if (!entries.length) return null;
  return h('div', { role: 'group', 'aria-label': title },
    oneRow ? null : title && h('h3', {}, title),
    h('div', { class: `chips${oneRow ? ' one-row' : ''}`, 'data-scroll': oneRow ? title : null }, entries.map(([value, label]) =>
      button(label, () => onPick(value), { kind: 'chip', key: `${title}:${value}`, 'aria-pressed': String(isOn(value)) }))));
}

let groups = 0;
/** Won, lost or void for one leg. */
export function resultPicker(result, name, onPick) {
  const group = `result-${groups++}`;
  return h('div', { class: 'segments', role: 'radiogroup', 'aria-label': `Result of ${name}` }, Object.entries(RESULTS).map(([value, label]) =>
    h('label', { class: value.toLowerCase() },
      h('input', { type: 'radio', name: group, value, checked: value === result, 'data-key': `${name}:${value}`, onchange: () => onPick(value) }), h('span', {}, label))));
}

/** A label, its input, and whatever goes before the typed text. */
export const field = (label, input, prefix) =>
  h('label', { class: 'field' }, h('span', { class: 'label' }, label), prefix ? h('span', { class: 'prefixed' }, prefix, input) : input);

let toastTimer;
export function toast(message, action) {
  const box = document.getElementById('toast');
  clearTimeout(toastTimer);
  box.replaceChildren(h('span', {}, message), ...(action ? [button(action.label, action.run, { kind: 'text' })] : []));
  box.classList.add('shown');
  if (!action) toastTimer = setTimeout(() => box.classList.remove('shown'), 4000);
}

/** Resolves to true only when the person taps the named action. */
export function confirm(title, text, action) {
  return new Promise((resolve) => {
    const dialog = h('dialog', { 'aria-label': title }, heading(title), h('p', {}, text),
      h('div', { class: 'row end' }, button('Cancel', () => dialog.close(), { kind: 'text' }), button(action, () => dialog.close('yes'), { kind: 'text' })));
    dialog.addEventListener('close', () => { dialog.remove(); resolve(dialog.returnValue === 'yes'); });
    document.body.append(dialog);
    dialog.showModal();
  });
}
