// Small helpers for building the page. Text always goes in as text, never as HTML, so nothing typed or restored can run.
import { RESULTS, hideMoney } from './domain.js';

let isCovered = false;
/** Covers amounts of money in everything drawn from now on, until it's switched off. */
export const coverMoney = (on) => { isCovered = on; };
/** What `make` returns, drawn with its amounts on show. */
export function uncovered(make) {
  const before = isCovered;
  isCovered = false;
  try {
    return make();
  } finally {
    isCovered = before;
  }
}
const cover = (text) => (isCovered && typeof text === 'string' ? hideMoney(text) : text);

export function add(element, child) {
  if (child == null || child === false) return;
  if (Array.isArray(child)) child.forEach((c) => add(element, c));
  else element.append(cover(child));
}

const SVG_TAGS = new Set(['svg', 'path', 'line', 'circle', 'text', 'g']);

export function h(tag, props = {}, ...children) {
  const isSvg = SVG_TAGS.has(tag);
  const element = isSvg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (!isSvg && (name === 'value' || name === 'checked')) element[name] = value;
    else element.setAttribute(name, value === true ? '' : name === 'aria-label' ? cover(value) : value);
  }
  add(element, children);
  return element;
}

const ICONS = {
  chart: 'M3.5,18.49l6,-6.01 4,4L22,6.92l-1.41,-1.41 -7.09,7.97 -4,-4L2,16.99z',
  list: 'M3,13h2v-2H3v2zM3,17h2v-2H3v2zM3,9h2V7H3v2zM7,13h14v-2H7v2zM7,17h14v-2H7v2zM7,7v2h14V7H7z',
  report: 'M14,2H6c-1.1,0 -1.99,0.9 -1.99,2L4,20c0,1.1 0.89,2 1.99,2H18c1.1,0 2,-0.9 2,-2V8l-6,-6zM16,18H8v-2h8v2zM16,14H8v-2h8v2zM13,9V3.5L18.5,9H13z',
  more: 'M12,8c1.1,0 2,-0.9 2,-2s-0.9,-2 -2,-2 -2,0.9 -2,2 0.9,2 2,2zM12,10c-1.1,0 -2,0.9 -2,2s0.9,2 2,2 2,-0.9 2,-2 -0.9,-2 -2,-2zM12,16c-1.1,0 -2,0.9 -2,2s0.9,2 2,2 2,-0.9 2,-2 -0.9,-2 -2,-2z',
  guide: 'M7.5,11C9.43,11 11,9.43 11,7.5S9.43,4 7.5,4S4,5.57 4,7.5S5.57,11 7.5,11zM7.5,6C8.33,6 9,6.67 9,7.5S8.33,9 7.5,9S6,8.33 6,7.5S6.67,6 7.5,6zM4,18.58L18.59,4l1.41,1.41L5.42,20zM16.5,13c-1.93,0 -3.5,1.57 -3.5,3.5s1.57,3.5 3.5,3.5s3.5,-1.57 3.5,-3.5S18.43,13 16.5,13zM16.5,18c-0.83,0 -1.5,-0.67 -1.5,-1.5s0.67,-1.5 1.5,-1.5s1.5,0.67 1.5,1.5S17.33,18 16.5,18z',
  back: 'M20,11H7.83l5.59,-5.59L12,4l-8,8 8,8 1.41,-1.41L7.83,13H20v-2z',
  filter: 'M10,18h4v-2h-4v2zM3,6v2h18V6H3zM6,13h12v-2H6v2z',
  eye: 'M12,4.5C7,4.5 2.73,7.61 1,12c1.73,4.39 6,7.5 11,7.5s9.27,-3.11 11,-7.5c-1.73,-4.39 -6,-7.5 -11,-7.5zM12,17c-2.76,0 -5,-2.24 -5,-5s2.24,-5 5,-5 5,2.24 5,5 -2.24,5 -5,5zM12,9c-1.66,0 -3,1.34 -3,3s1.34,3 3,3 3,-1.34 3,-3 -1.34,-3 -3,-3z',
  eyeOff: 'M12,7c2.76,0 5,2.24 5,5 0,0.65 -0.13,1.26 -0.36,1.83l2.92,2.92c1.51,-1.26 2.7,-2.89 3.43,-4.75 -1.73,-4.39 -6,-7.5 -11,-7.5 -1.4,0 -2.74,0.25 -3.98,0.7l2.16,2.16C10.74,7.13 11.35,7 12,7zM2,4.27l2.28,2.28 0.46,0.46C3.08,8.3 1.78,10.02 1,12c1.73,4.39 6,7.5 11,7.5 1.55,0 3.03,-0.3 4.38,-0.84l0.42,0.42L19.73,22 21,20.73 3.27,3 2,4.27zM7.53,9.8l1.55,1.55c-0.05,0.21 -0.08,0.43 -0.08,0.65 0,1.66 1.34,3 3,3 0.22,0 0.44,-0.03 0.65,-0.08l1.55,1.55c-0.67,0.33 -1.41,0.53 -2.2,0.53 -2.76,0 -5,-2.24 -5,-5 0,-0.79 0.2,-1.53 0.53,-2.2zM11.84,9.02l3.15,3.15 0.02,-0.16c0,-1.66 -1.34,-3 -3,-3l-0.17,0.01z',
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

export const stepNote = (step, ...buttons) => h('section', { class: 'step-note', tabindex: -1, 'aria-label': step.title },
  h('p', { class: 'step-count' }, step.count), h('div', { class: 'big' }, step.title), h('p', {}, step.detail),
  buttons.length > 0 && h('div', { class: 'row end' }, buttons));

let pointer;
/** Darkens the page around `target`, with an arrow to it from a note. Only the target and the note's buttons can be tapped. No target takes it away. */
export function pointAt(target, step, ...buttons) {
  const isNew = pointer?.step !== step;
  pointer?.stop();
  pointer = null;
  if (!target) return;
  const dark = h('div', { class: 'pointer-dark' });
  const ring = h('div', { class: 'pointer-ring' });
  const arrow = h('svg', { class: 'pointer-arrow', viewBox: '0 0 32 52', width: 32, height: 52, 'aria-hidden': 'true' }, h('path', { d: 'M16,48V4M4,16L16,4L28,16' }));
  const note = stepNote(step, ...buttons);
  const box = h('div', { class: `pointer${isNew ? ' new' : ''}` }, dark, ring, arrow, note);
  const place = () => {
    const at = target.getBoundingClientRect();
    const [left, top, right, bottom] = [at.left - 6, at.top - 6, at.right + 6, at.bottom + 6];
    const above = (top + bottom) / 2 > innerHeight / 2;
    // The hole is cut out of the dark part, so a tap there lands on the real button.
    dark.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${left}px ${top}px, ${right}px ${top}px, ${right}px ${bottom}px, ${left}px ${bottom}px, ${left}px ${top}px)`;
    Object.assign(ring.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
    Object.assign(arrow.style, { left: `${(left + right) / 2 - 16}px`, top: `${above ? top - 60 : bottom + 8}px` });
    arrow.classList.toggle('down', above);
    Object.assign(note.style, above ? { top: '', bottom: `${innerHeight - top + 72}px`, maxHeight: `${top - 84}px` } : { bottom: '', top: `${bottom + 72}px`, maxHeight: `${innerHeight - bottom - 84}px` });
  };
  const listen = new AbortController();
  for (const name of ['resize', 'scroll']) addEventListener(name, place, { signal: listen.signal });
  pointer = { step, stop: () => { listen.abort(); box.remove(); } };
  document.body.append(box);
  place();
  // Starts a screen reader on the note.
  if (isNew) note.focus({ preventScroll: true });
}

let toastTimer;
export function toast(message, action) {
  const box = document.getElementById('toast');
  clearTimeout(toastTimer);
  box.replaceChildren(h('span', {}, message), ...(action ? [button(action.label, action.run, { kind: 'text' })] : []));
  box.classList.add('shown');
  if (!action) toastTimer = setTimeout(() => box.classList.remove('shown'), 4000);
}

/** Resolves to true only when the person taps the named action. */
export function confirm(title, text, action, cancel = 'Cancel') {
  return new Promise((resolve) => {
    const dialog = h('dialog', { 'aria-label': title }, heading(title), h('p', {}, text),
      h('div', { class: 'row end' }, cancel && button(cancel, () => dialog.close(), { kind: 'text' }), button(action, () => dialog.close('yes'), { kind: 'text' })));
    dialog.addEventListener('close', () => { dialog.remove(); resolve(dialog.returnValue === 'yes'); });
    document.body.append(dialog);
    dialog.showModal();
  });
}
