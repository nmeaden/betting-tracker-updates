// The bar along the top of the tabs, as in ui/HeaderBar.kt and ui/Ball.kt: a title that flips, a ball, the eye that hides amounts, and a
// slip to pull down. The page is drawn afresh after each change, but this is made once and kept, so nothing stops halfway.
import { hideMoney } from './domain.js';
import { h, icon } from './ui.js';

const isStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- The ball ----

const RADIUS = 19;
const FASTEST = 1900;
const LONGEST = 7;
const limited = (v) => Math.max(-FASTEST, Math.min(FASTEST, v));

/** The ball thrown round the screen until it settles, then springing home. domain/BallFlight.kt has the same sums. */
export class BallFlight {
  constructor(x, y, vx, vy, turn = 0) {
    Object.assign(this, { x, y, vx: limited(vx), vy: limited(vy), turn, resting: 0, flying: 0, isGoingHome: false });
  }

  /** Moves it on by `seconds`. True once it's home. */
  step(seconds, width, floor, homeX, homeY) {
    // A dropped frame would otherwise throw it through a wall.
    const t = Math.max(0, Math.min(0.03, seconds));
    if (this.isGoingHome) {
      this.vx += ((homeX - this.x) * 90 - this.vx * 13) * t;
      this.vy += ((homeY - this.y) * 90 - this.vy * 13) * t;
      this.x += this.vx * t;
      this.y += this.vy * t;
    } else {
      this.vy += 1900 * t;
      this.x += this.vx * t;
      this.y += this.vy * t;
      const right = width - RADIUS;
      if (this.x < RADIUS || this.x > right) {
        this.x = this.x < RADIUS ? RADIUS : right;
        this.vx *= -0.78;
      }
      if (this.y < RADIUS) {
        this.y = RADIUS;
        this.vy = Math.abs(this.vy) * 0.6;
      }
      if (this.y > floor - RADIUS) {
        this.y = floor - RADIUS;
        this.vx *= 0.94;
        if (Math.abs(this.vy) < 90) {
          this.vy = 0;
          this.vx *= 1 - 2.5 * t;
          this.resting += t;
        } else this.vy = -Math.abs(this.vy) * 0.72;
      }
      this.flying += t;
      if (this.resting > 0.5 || this.flying > LONGEST) this.isGoingHome = true;
    }
    this.turn += (this.vx / RADIUS) * 57 * t;
    return this.isGoingHome && Math.hypot(homeX - this.x, homeY - this.y) < 0.6 && Math.hypot(this.vx, this.vy) < 12;
  }
}

// The markings from ui/SportsObjects.kt, on a 100 by 100 square.
const at = (radius, degrees, x = 50, y = 50) => [x + radius * Math.cos((degrees * Math.PI) / 180), y + radius * Math.sin((degrees * Math.PI) / 180)];
const point = (...args) => at(...args).map((n) => n.toFixed(1)).join(' ');
const FIVE = [0, 1, 2, 3, 4].map((i) => -90 + 72 * i);
const pentagon = (x, y, radius, turn) => `M${[0, 1, 2, 3, 4].map((i) => point(radius, turn + i * 72, x, y)).join('L')}Z`;
const PATCHES = pentagon(50, 50, 15, -90) + FIVE.map((a) => pentagon(...at(47, a), 16, a + 180)).join('');
const SEAMS = FIVE.map((a) => `M${point(15, a)}L${point(31, a)}L${point(36, a - 36)}M${point(31, a)}L${point(36, a + 36)}L${point(47, a + 36)}`).join('');
const SPORTS = [
  () => h('path', { d: 'M20 8C46 28 46 72 20 92M80 8C54 28 54 72 80 92', 'stroke-width': 5 }),
  () => [h('path', { d: PATCHES, class: 'patches' }), h('path', { d: SEAMS, 'stroke-width': 3 })],
  () => h('path', { d: 'M50 2V98M2 50H98M16 12C38 34 38 66 16 88M84 12C62 34 62 66 84 88', 'stroke-width': 3 }),
];
const SHADE = 'M84 16A48 48 0 1 1 16 84A54 54 0 0 0 84 16Z';

function makeBall(spot) {
  let sport = 0;
  let flight = null;
  let held = null;
  let last = 0;
  let turn = 0;
  const ball = h('button', { type: 'button', class: 'ball', 'aria-label': 'Ball, just for fun. Bounce it.' });
  const paint = () => ball.replaceChildren(h('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }, h('circle', { cx: 50, cy: 50, r: 46 }), h('g', {}, SPORTS[sport](), h('path', { d: SHADE, class: 'shade' }))));
  const home = () => { const box = spot.getBoundingClientRect(); return [box.left + box.width / 2, box.top + box.height / 2]; };
  const put = (x, y) => { ball.style.transform = `translate(${x - 24}px, ${y - 24}px) rotate(${turn}deg)`; };
  const settle = () => { if (!flight && !held && spot.isConnected) put(...home()); };
  const frame = (now) => {
    if (!flight) return;
    if (!spot.isConnected) { flight = null; return; }
    const isHome = flight.step((now - last) / 1000, document.documentElement.clientWidth, document.querySelector('nav').getBoundingClientRect().top, ...home());
    last = now;
    turn = flight.turn;
    if (isHome) flight = null;
    if (flight) { put(flight.x, flight.y); requestAnimationFrame(frame); } else settle();
  };
  const throwIt = (x, y, vx, vy) => {
    if (isStill()) return settle();
    flight = new BallFlight(x, y, vx, vy, turn);
    last = performance.now();
    requestAnimationFrame(frame);
  };
  const poke = (x, y) => {
    sport = (sport + 1) % SPORTS.length;
    paint();
    throwIt(x, y, (Math.random() < 0.5 ? -1 : 1) * (160 + Math.random() * 200), -260);
  };
  ball.addEventListener('pointerdown', (e) => {
    const [x, y] = flight ? [flight.x, flight.y] : home();
    flight = null;
    ball.setPointerCapture(e.pointerId);
    held = { x, y, fromX: e.clientX, fromY: e.clientY, moved: false, trail: [[x, y, e.timeStamp]] };
  });
  ball.addEventListener('pointermove', (e) => {
    if (!held) return;
    const [dx, dy] = [e.clientX - held.fromX, e.clientY - held.fromY];
    held.moved ||= Math.hypot(dx, dy) > 6;
    if (!held.moved) return;
    held.trail = [...held.trail, [held.x + dx, held.y + dy, e.timeStamp]].slice(-5);
    put(held.x + dx, held.y + dy);
  });
  const drop = (e) => {
    if (!held) return;
    const { moved, trail } = held;
    held = null;
    const [x0, y0, t0] = trail[0];
    const [x, y] = trail.at(-1);
    const seconds = Math.max(0.016, (e.timeStamp - t0) / 1000);
    if (moved) throwIt(x, y, (x - x0) / seconds, (y - y0) / seconds); else poke(x, y);
  };
  ball.addEventListener('pointerup', drop);
  ball.addEventListener('pointercancel', drop);
  // A tap has been dealt with above, so this is only for a keyboard or a screen reader.
  ball.addEventListener('click', (e) => { if (e.detail === 0 && !flight) poke(...home()); });
  addEventListener('scroll', settle, { passive: true });
  addEventListener('resize', settle);
  paint();
  return { ball, settle };
}

// ---- The bar ----

/** `onHide` is told when the eye is tapped, and `onMenu` opens the settings. */
export function makeHeader({ onHide, onMenu }) {
  let views = [];
  let view = 0;
  let lines = [];
  let isHidden = false;
  let isOpen = false;
  let drag = null;
  const shown = (text) => (isHidden ? hideMoney(text) : text);

  const title = h('h1', {});
  const spot = h('span', { class: 'ball-spot' });
  const eye = h('button', { type: 'button', class: 'icon eye', 'data-key': 'eye', onclick: () => onHide(!isHidden) });
  const grip = h('button', { type: 'button', class: 'grip', 'data-key': 'grip', onclick: () => settle(!isOpen) }, h('span', {}));
  const slip = h('button', { type: 'button', class: 'slip', 'aria-label': "Put this month's slip away", onclick: () => settle(false) });
  const drawer = h('div', { class: 'drawer', inert: true }, slip);
  const element = h('div', { class: 'top-bar' },
    h('div', { class: 'bar' }, title, spot, eye, h('button', { type: 'button', class: 'icon', 'aria-label': 'Settings, backup and more', 'data-key': 'Settings, backup and more', onclick: onMenu }, icon('more')), grip),
    drawer);
  const { ball, settle: settleBall } = makeBall(spot);
  document.body.append(ball);

  function drawTitle(flips) {
    const { label, value } = views[view] ?? views[0];
    if (views.length === 1) return title.replaceChildren(value);
    const letters = [...shown(value)].map((letter, i) => h('i', { class: flips ? 'flap' : null, style: `animation-delay:${i * 28}ms` }, letter));
    title.replaceChildren(h('button', {
      type: 'button', class: 'flip', 'data-key': 'flip', 'aria-label': `${label} ${shown(value)}. Flip to the next figure.`,
      onclick: () => { view = (view + 1) % views.length; drawTitle(true); title.firstChild.focus({ preventScroll: true }); },
    }, h('span', { class: 'flip-words' }, label && h('small', {}, label), h('span', { class: `flaps${value.length > 9 ? ' long' : ''}` }, letters)),
    h('svg', { viewBox: '0 0 12 20', width: 12, height: 20, 'aria-hidden': 'true' }, h('path', { d: 'M1.5 7L6 2L10.5 7M1.5 13L6 18L10.5 13' }))));
  }
  const drawSlip = () => slip.replaceChildren(...lines.map(({ label, value }) => h('span', { class: 'slip-line' }, h('span', {}, label), h('b', {}, shown(value)))));

  function settle(open) {
    isOpen = open;
    drawer.classList.add('eased');
    drawer.style.height = open ? `${slip.offsetHeight}px` : '0px';
    drawer.inert = !open;
    grip.setAttribute('aria-expanded', String(open));
    grip.setAttribute('aria-label', open ? "Put this month's slip away" : "Pull down this month's slip");
  }

  // The bar and the slip both follow the finger. A short push up is enough to put it away.
  element.addEventListener('pointerdown', (e) => { drag = { y: e.clientY, from: drawer.offsetHeight, moved: false, trail: [[e.clientY, e.timeStamp]] }; });
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    const by = e.clientY - drag.y;
    if (!drag.moved) {
      if (Math.abs(by) < 7) return;
      drag.moved = true;
      drawer.classList.remove('eased');
    }
    drag.trail = [...drag.trail, [e.clientY, e.timeStamp]].slice(-5);
    const [full, want] = [slip.offsetHeight, drag.from + by];
    // Past its full length it stretches less than the finger moves.
    drawer.style.height = `${Math.max(0, want > full ? full + (want - full) * 0.25 : want)}px`;
  });
  const letGo = (e) => {
    if (!drag) return;
    const { moved, trail } = drag;
    drag = null;
    if (!moved) return;
    // The finger often ends on a button, which mustn't count as a tap on it.
    const stop = (click) => { click.stopPropagation(); click.preventDefault(); };
    element.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => element.removeEventListener('click', stop, { capture: true }));
    const speed = ((e.clientY - trail[0][0]) / Math.max(16, e.timeStamp - trail[0][1])) * 1000;
    settle(speed < -250 ? false : speed > 250 ? true : drawer.offsetHeight > slip.offsetHeight * (isOpen ? 0.85 : 0.25));
  };
  addEventListener('pointerup', letGo);
  addEventListener('pointercancel', letGo);

  // Swiping up on the page puts it away too.
  let touch = null;
  addEventListener('touchstart', (e) => { touch = isOpen && !element.contains(e.target) ? e.touches[0].clientY : null; }, { passive: true });
  addEventListener('touchmove', (e) => { if (touch !== null && touch - e.touches[0].clientY > 12) { touch = null; settle(false); } }, { passive: true });
  addEventListener('wheel', (e) => { if (isOpen && e.deltaY > 0) settle(false); }, { passive: true });
  settle(false);

  let isNew = true;
  return {
    element,
    /** `next` is the title's views and the slip's lines, as domain.js gives them. */
    update(next) {
      ({ views, lines, isHidden } = next);
      if (!views[view]) view = 0;
      drawTitle(isNew);
      isNew = false;
      drawSlip();
      eye.replaceChildren(icon(isHidden ? 'eyeOff' : 'eye'));
      eye.setAttribute('aria-label', isHidden ? 'Show amounts' : 'Hide amounts');
      eye.classList.toggle('on', isHidden);
      if (isOpen) settle(true);
    },
    /** Call once the bar is on the page, or when something else has taken its place. */
    placed(isThere) {
      ball.hidden = !isThere;
      if (isThere) settleBall(); else settle(false);
    },
  };
}
