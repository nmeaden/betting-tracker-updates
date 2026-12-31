import {
  ABOUT, NO_FILTER, ODDS_BANDS, PRESETS, PROJECTION_MINIMUM, RESULTS, STATUSES, activeFilters, applyFilter, breakEvenRate, dayAndMonth, formatDate, formatMoney,
  instincts, isDecided, isPickLogged, isSettled, legStrikeRates, limitUsed, matchesLeg, moneyLine, monthAndYear, monthName, nextPick, oddsText, parseMoney,
  percent, pickKey, pickOdds, pickOneIn, plainMoney, plural, profit, profitByPeriod, project, readPicks, returnPence, runningProfit, statusOf,
  strikeRateTrend, summarise, todayHere, weekReport, writeReport,
} from './domain.js';
import { barChart, legBars, lineChart } from './charts.js';
import { BackupError, Store, fromBackup, toBackup, toCsv } from './store.js';
import { draftFromBet, draftFromPick, draftWithSlip, drawForm, newDraft, slipNote } from './form.js';
import { ReaderError, readPhotos } from './photo.js';
import { button, chips, confirm, dot, empty, field, h, heading, icon, panel, resultPicker, row, small, spread, toast } from './ui.js';

const PICKS = 'https://raw.githubusercontent.com/nmeaden/betting-tracker-updates/main/picks.json';
const USUAL_STAKE = 500;

const app = document.getElementById('app');
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(navigator.userAgent);
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

let store;
let today = todayHere();
let installPrompt = null;
/** What is on top of the tabs: null, 'settings', 'about', a slip being read, or a bet being typed in. */
let page = null;
const ui = { tab: 'overview', filter: NO_FILTER, chart: 'RUNNING', period: 'WEEK', window: '10', grouping: 'SPORT', asTable: false, selected: null, openResults: new Set(), showReasons: false };

// ---- Changing things ----

/** Runs a change to the saved bets, and says so if the device refuses it. */
function change(action, done) {
  try {
    action();
  } catch (error) {
    console.error(error);
    toast("That couldn't be saved. This device may be out of space.");
    return false;
  }
  // Asks the browser not to clear the bets when it runs short of space.
  navigator.storage?.persist?.().catch(() => {});
  ui.selected = null;
  if (done) toast(done);
  return true;
}

function setLegs(bet, legs) {
  const next = { ...bet, legs };
  if (change(() => store.save(next), isSettled(next) ? `Settled: ${STATUSES[statusOf(next)].toLowerCase()}, ${formatMoney(profit(next), true)}` : null)) draw();
}
const setResult = (bet, i, result) => setLegs(bet, bet.legs.map((l, j) => (j === i ? { ...l, result } : l)));
const allWon = (bet) => setLegs(bet, bet.legs.map((l) => (l.result === 'PENDING' ? { ...l, result: 'WON' } : l)));

function setFilter(changes) {
  ui.filter = { ...ui.filter, ...changes };
  ui.selected = null;
  draw();
}
function set(changes) {
  Object.assign(ui, { selected: null }, changes);
  draw();
}

// ---- Moving between pages. The phone's back button works because each page is a step in the browser's history. ----

function open(next) {
  page = next;
  history.pushState({ page: true }, '');
  draw();
  scrollTo(0, 0);
}
/** Goes from one page to another in the same step, so Back returns to the tabs. */
function swap(next) {
  page = next;
  draw();
  scrollTo(0, 0);
}
const openBet = (bet) => openForm(draftFromBet(bet));
const openForm = (draft, note) => open({ draft, note, original: JSON.stringify(draft) });
const isChanged = () => page?.draft && JSON.stringify(page.draft) !== page.original;

function close() {
  page = null;
  history.back();
}

addEventListener('popstate', async () => {
  if (isChanged()) {
    history.pushState({ page: true }, '');
    const asked = page;
    if (await confirm('Discard your changes?', page.draft.id ? 'The bet will stay as it was.' : "This bet won't be saved.", 'Discard') && page === asked) close();
    return;
  }
  page = null;
  draw();
  scrollTo(0, 0);
});

// ---- Files ----

async function saveFile(name, type, contents) {
  const file = new File([contents], name, { type });
  // Home screen apps on an iPhone can't download, but they can share to Files.
  if (isApple && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      if (error.name !== 'AbortError') toast("The file couldn't be shared.");
    }
    return;
  }
  const link = h('a', { href: URL.createObjectURL(file), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  toast('Saved to your downloads');
}

function restore() {
  const input = h('input', { type: 'file', accept: '.json,application/json,text/plain' });
  input.addEventListener('change', async () => {
    try {
      const bets = fromBackup(await input.files[0].text());
      const replaced = store.bets.length ? `This replaces the ${plural(store.bets.length, 'bet')} on this device with the ${plural(bets.length, 'bet')} in the backup.` : `The backup has ${plural(bets.length, 'bet')} in it.`;
      if (await confirm('Restore this backup?', replaced, 'Restore') && change(() => store.restore(bets), `${plural(bets.length, 'bet')} restored`)) draw();
    } catch (error) {
      toast(error instanceof BackupError ? error.message : "That file couldn't be read.");
    }
  });
  input.click();
}

/** Fills in a new bet from a slip photo, or from several screenshots of one long bet. They stay on the device, and aren't kept. */
function startFromPhoto() {
  const input = h('input', { type: 'file', accept: 'image/*', multiple: true });
  input.addEventListener('change', async () => {
    const files = [...input.files];
    if (!files.length) return;
    const reading = { reading: true };
    open(reading);
    let draft = newDraft(today);
    let note;
    try {
      const { slip, left } = await readPhotos(files);
      if (slip) draft = draftWithSlip(draft, slip, store.bets.flatMap((b) => b.legs));
      note = slipNote(slip, draft, left);
    } catch (error) {
      console.error(error);
      note = error instanceof ReaderError ? "The slip reader couldn't start. Check you're online and try again, or type the bet in." : "That picture couldn't be opened, so please type the bet in.";
    }
    // They may have gone back while it was reading.
    if (page !== reading) return;
    page = { draft, note, original: JSON.stringify(draft) };
    draw();
    scrollTo(0, 0);
  });
  input.click();
}

// ---- Shared pieces ----

const legDetail = (parts) => parts.filter((p) => p.trim()).join(' · ');
const legLine = (selection, detail, odds) => h('div', { class: 'leg' }, h('div', {}, h('strong', {}, selection), small(detail)), h('b', {}, odds));

function settleCard(bet, compact) {
  const showResults = !compact || ui.openResults.has(bet.id);
  return panel(
    spread(dot('PENDING', `${formatDate(bet.date, today)}: Pending`), button('Edit', () => openBet(bet), { kind: 'text', key: `edit:${bet.id}` })),
    h('strong', {}, moneyLine(bet)),
    bet.confidence != null && h('p', {}, `You're ${bet.confidence}% sure`),
    bet.legs.map((leg, i) => [
      h('hr'), legLine(leg.selection, legDetail([leg.event, leg.market, leg.sport]), leg.odds ? oddsText(leg.odds) : ''),
      showResults && resultPicker(leg.result, `${leg.selection}, leg ${i + 1}`, (result) => setResult(bet, i, result)),
    ]),
    row(button('All won', () => allWon(bet), { kind: 'filled', key: `won:${bet.id}` }),
      !showResults && button('Leg by leg', () => { ui.openResults.add(bet.id); draw(); }, { key: `legs:${bet.id}` })));
}

function settledCard(bet) {
  const sure = bet.confidence == null ? '' : bet.ratedLate ? `. Rated ${bet.confidence}% afterwards.` : `. You were ${bet.confidence}% sure.`;
  return h('button', { type: 'button', class: 'panel', 'data-key': `bet:${bet.id}`, onclick: () => openBet(bet) },
    spread(dot(statusOf(bet), `${formatDate(bet.date, today)}: ${STATUSES[statusOf(bet)]}`), h('b', {}, formatMoney(profit(bet), true))),
    bet.legs.map((leg) => h('span', { class: 'settled-leg' }, h('span', {}, leg.selection), h('span', {}, leg.odds ? oddsText(leg.odds) : ''), dot(leg.result, RESULTS[leg.result]))),
    h('span', { class: 'small' }, moneyLine(bet) + sure));
}

function filterBar(shown) {
  const active = activeFilters(ui.filter);
  return spread(
    h('button', { type: 'button', class: 'outlined', 'data-key': 'filter', onclick: showFilters }, icon('filter'), active ? `Filters: ${active}` : 'Filter'),
    active > 0 && button('Clear', () => setFilter(NO_FILTER)),
    h('span', { class: 'pill' }, active ? `${shown} of ${plural(store.bets.length, 'bet')}` : plural(store.bets.length, 'bet')));
}

function showFilters() {
  const legs = store.bets.flatMap((b) => b.legs);
  // Values in use, plus any still selected, so a chip can always be switched off again.
  const inUse = (values, chosen) => Object.fromEntries([...new Set([...values, ...chosen])].filter((v) => v.trim()).sort().map((v) => [v, v]));
  const dialog = h('dialog', { class: 'sheet', 'aria-label': 'Filter' });
  const fill = () => {
    const f = ui.filter;
    const pick = (name) => (value) => {
      setFilter({ [name]: f[name].includes(value) ? f[name].filter((v) => v !== value) : [...f[name], value] });
      fill();
    };
    const group = (title, name, options) => chips(title, options, (v) => f[name].includes(v), pick(name));
    const bookmakers = inUse(store.bets.map((b) => b.bookmaker), f.bookmakers);
    const date = (label, name) => {
      const input = h('input', { type: 'date', value: f[name] ?? '', onchange: () => { setFilter({ [name]: input.value || null }); fill(); } });
      return field(label, input);
    };
    const focused = document.activeElement?.dataset?.key;
    const scrolled = dialog.querySelector('.scroll')?.scrollTop ?? 0;
    dialog.replaceChildren(
      h('div', { class: 'scroll stack' },
        chips('Dates', PRESETS, (v) => v === f.preset, (preset) => { setFilter({ preset }); fill(); }),
        f.preset === 'CUSTOM' ? row(date('From', 'from'), date('To', 'to')) : '',
        group('Result', 'statuses', STATUSES),
        group('Sport', 'sports', inUse(legs.map((l) => l.sport), f.sports)),
        group('Market', 'markets', inUse(legs.map((l) => l.market), f.markets)) ?? '',
        group('Odds', 'oddsBands', ODDS_BANDS),
        Object.keys(bookmakers).length > 1 || f.bookmakers.length ? group('Bookmaker', 'bookmakers', bookmakers) : ''),
      button(`Show ${plural(applyFilter(f, store.bets, today).length, 'bet')}`, () => dialog.close(), { kind: 'filled' }));
    dialog.querySelector('.scroll').scrollTop = scrolled;
    if (focused) dialog.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  };
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  fill();
  document.body.append(dialog);
  dialog.showModal();
}

/** Steps for putting the app on the home screen, shown only in a browser. */
function installCard() {
  if (isInstalled() || store.settings.hideInstall || !(isApple || isAndroid || installPrompt)) return null;
  const hide = button('Not now', () => { if (change(() => store.set('hideInstall', true))) draw(); }, { kind: 'text' });
  if (isApple) {
    return panel(heading('Put this on your home screen first'),
      h('p', {}, "Do this before you add any bets. The home screen app keeps its own bets, so ones you add here won't be in it."),
      h('ol', {},
        h('li', {}, 'In Safari, tap Share. If you can\'t see it, tap the menu button beside the address (three lines or three dots) first.'),
        h('li', {}, 'Tap Add to Home Screen. You may need to scroll down or tap View More to find it.'),
        h('li', {}, 'Leave Open as Web App switched on, and tap Add.')),
      row(hide));
  }
  return panel(heading('Put this on your home screen'),
    installPrompt ? h('p', {}, 'It opens like any other app, and works without a connection.')
      : h('p', {}, 'In Chrome, tap the three dots, then Install and create shortcut (Add to home screen on older versions), then Install.'),
    row(installPrompt && button('Install', async () => {
      const prompt = installPrompt;
      installPrompt = null;
      await prompt.prompt();
      draw();
    }, { kind: 'filled' }), hide));
}

// ---- Overview ----

function pickCard() {
  const pick = nextPick(readPicks(store.settings.picks), today);
  if (!pick || pickKey(pick) === store.settings.skippedPick || isPickLogged(pick, store.bets)) return null;
  const { limit } = store.settings;
  if (limit && limitUsed(limit, store.bets, today) >= limit.pence) return null;
  const day = formatDate(pick.date, today);
  if (!pick.legs.length) return panel(heading(day === 'Today' ? 'No pick today' : `No pick for ${day}`), h('p', { class: 'muted' }, pick.note || 'Nothing looked good enough.'));
  const odds = pickOdds(pick);
  const oneIn = pickOneIn(pick);
  const summary = [odds && `${formatMoney(USUAL_STAKE)} returns about ${formatMoney(returnPence(USUAL_STAKE, odds))}`, oneIn && `${odds ? 'about' : 'About'} ${oneIn} to win`].filter(Boolean).join(', ');
  return panel(
    spread(heading(['Today', 'Tomorrow'].includes(day) ? `${day}'s pick` : `Pick for ${day}`),
      button(ui.showReasons ? 'Hide reasons' : 'Why these?', () => { ui.showReasons = !ui.showReasons; draw(); }, { kind: 'text', key: 'reasons' })),
    summary && h('strong', {}, summary),
    pick.legs.map((leg) => [
      h('hr'), legLine(leg.selection, legDetail([leg.event, leg.market, leg.start]), leg.odds),
      ui.showReasons && h('p', {}, `${leg.chance ? `Rated ${leg.chance}% to win. ` : ''}${leg.why}`),
    ]),
    ui.showReasons && [pick.note && h('p', {}, pick.note), small('Odds and chances are estimates, so check the prices with your bookmaker.')],
    row(button('I placed this', () => openForm(draftFromPick(pick, today), 'Filled in from the pick. Change the odds to match your bookmaker.'), { kind: 'filled' }),
      button('Not this one', () => { if (change(() => store.set('skippedPick', pickKey(pick)))) draw(); })));
}

function limitCard() {
  const { limit } = store.settings;
  if (!limit) return null;
  const used = limitUsed(limit, store.bets, today);
  const left = limit.pence - used;
  return panel(
    heading(left > 0 ? `${formatMoney(left)} left for ${monthName(today)}` : `You've reached your limit for ${monthName(today)}`),
    h('div', { class: `track${left > 0 ? '' : ' over'}` }, h('div', { style: `width:${Math.min(100, (100 * used) / limit.pence)}%` })),
    small(`${formatMoney(used)} ${limit.kind === 'STAKED' ? 'staked' : 'lost'} of your ${formatMoney(limit.pence)} limit.${left > 0 ? '' : ' Picks are hidden until next month.'}`));
}

const CHARTS = { RUNNING: 'Running profit', PERIOD: 'Profit by period', STRIKE: 'Strike rate', LEGS: 'Leg results' };
const PERIODS = { DAY: 'Day', WEEK: 'Week', MONTH: 'Month' };
const WINDOWS = { 10: 'Last 10 bets', 30: 'Last 30 bets', ALL: 'All so far' };
const GROUPINGS = { SPORT: 'By sport', MARKET: 'By market' };

const pounds = (value) => formatMoney(Math.round(value * 100), true);
const axisPounds = (value) => formatMoney(Math.round(value * 100)).replace(/\.00$/, '');
const wholePercent = (value) => `${Math.round(value)}%`;
const table = (rows, label) => h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, h('span', { class: 'hidden' }, 'Period')), h('th', {}, label))),
  h('tbody', {}, rows.map(([name, value]) => h('tr', {}, h('td', {}, name), h('td', {}, value)))));

function datedChart(points, name, format, label, needs, chart) {
  if (!points.length) return empty('Nothing to chart', needs ? `This needs ${needs} won or lost bets.` : 'No matching bets have a result yet.');
  if (ui.asTable) return table([...points].reverse().map((p) => [name(p.date), format(p.value)]), label);
  const box = h('div', { class: 'stack' });
  const width = Math.max(240, Math.min(innerWidth, 640) - 64);
  const fill = () => {
    const point = ui.selected === null ? null : points[ui.selected];
    // Only the detail and the drawing change while a finger is moving, so the page doesn't jump.
    box.replaceChildren(chart(width, (i) => { if (i !== ui.selected) { ui.selected = i; fill(); } }),
      ...(point ? [
        h('div', {}, h('div', { class: 'big' }, format(point.value)), h('p', { class: 'muted' }, `${label}, ${name(point.date)}`)),
        ...point.bets.map((bet) => spread(dot(statusOf(bet), `${formatDate(bet.date, today)}: ${formatMoney(profit(bet), true)}`), button('Edit bet', () => openBet(bet), { kind: 'text' }))),
      ] : [small('Tap or drag across the chart for details.')]));
  };
  fill();
  return box;
}

function chartBody(shown, breakEven) {
  const day = (date) => formatDate(date, today);
  if (ui.chart === 'RUNNING') {
    const points = runningProfit(shown);
    return datedChart(points, day, pounds, 'Total profit', null, (width, pick) =>
      lineChart(width, points, axisPounds, ui.selected, pick, `Running profit, now ${pounds(points.at(-1).value)}`));
  }
  if (ui.chart === 'PERIOD') {
    const points = profitByPeriod(shown, ui.period);
    const name = { DAY: day, WEEK: (date) => `Week of ${Number(date.slice(8))} ${monthAndYear(date)}`, MONTH: monthAndYear }[ui.period];
    return [chips('Period', PERIODS, (v) => v === ui.period, (period) => set({ period }), { oneRow: true }),
      datedChart(points, name, pounds, 'Profit', null, (width, pick) => barChart(width, points, axisPounds, ui.selected, pick, `Profit for each ${PERIODS[ui.period].toLowerCase()}`))];
  }
  if (ui.chart === 'STRIKE') {
    const needs = ui.window === 'ALL' ? null : Number(ui.window);
    const points = strikeRateTrend(shown, needs);
    return [chips('Bets counted', WINDOWS, (v) => v === ui.window, (window) => set({ window }), { oneRow: true }),
      points.length > 0 && !ui.asTable && h('p', { class: 'reference-key' }, `Break even ${percent(breakEven)}`),
      datedChart(points, day, wholePercent, `Strike rate, ${WINDOWS[ui.window].toLowerCase()}`, needs, (width, pick) =>
        lineChart(width, points, wholePercent, ui.selected, pick, `Strike rate, now ${wholePercent(points.at(-1).value)}, against ${percent(breakEven)} to break even`, { reference: breakEven * 100, fixed: true }))];
  }
  const groups = legStrikeRates(shown.flatMap((b) => b.legs).filter((l) => matchesLeg(ui.filter, l)), (l) => (ui.grouping === 'SPORT' ? l.sport : l.market));
  return [chips('Group by', GROUPINGS, (v) => v === ui.grouping, (grouping) => set({ grouping }), { oneRow: true }),
    !groups.length ? empty('Nothing to chart', 'No matching legs have a result yet.')
      : ui.asTable ? table(groups.map((g) => [g.name, `${g.won} of ${g.total} (${percent(g.rate)})`]), 'Won') : legBars(groups)];
}

function projectionCard() {
  const p = project(store.bets, today);
  if (!p) return panel(heading('Projection'), h('p', { class: 'muted' }, `This starts after ${PROJECTION_MINIMUM} won or lost bets. You have ${store.bets.filter(isDecided).length}.`));
  const column = (label, e) => h('div', {}, small(label), h('div', { class: 'big' }, formatMoney(e.expectedPence, true)), small(`Likely ${formatMoney(e.lowPence, true)} to ${formatMoney(e.highPence, true)}`));
  return panel(heading('Projection'), row(column('Next 30 days', p.next30Days), column("This month's finish", p.thisMonth)),
    small(`Based on winning ${percent(p.strikeRate)} of your last ${plural(p.basedOn, 'bet')}. ${p.isEarly ? "That's a small sample, so treat this as a rough guess." : 'It moves as each result comes in.'}`));
}

function overview() {
  const { bets } = store;
  const waiting = bets.filter((b) => !isSettled(b));
  const top = [
    waiting[0] && settleCard(waiting[0], true),
    waiting.length > 1 && button(`${plural(waiting.length - 1, 'bet')} more waiting`, () => showTab('bets')),
    pickCard(), limitCard(),
  ];
  if (!bets.some(isSettled)) return [installCard(), top, panel(empty('Nothing to chart yet', 'Your numbers start once a bet has a result.')), aboutLink()];
  const shown = applyFilter(ui.filter, bets, today);
  const s = summarise(shown);
  const breakEven = breakEvenRate(shown);
  const winnings = store.settings.headline === 'WINNINGS';
  const tile = (label, value, detail) => h('div', { class: 'panel tile' }, small(label), h('div', { class: 'big' }, value), small(detail));
  return [
    h('header', { class: 'headline' }, chips('Headline', { PROFIT: 'Total profit', WINNINGS: 'Total winnings' }, (v) => (v === 'WINNINGS') === winnings, (v) => { if (change(() => store.set('headline', v))) draw(); }, { oneRow: true }),
      h('div', { class: 'hero' }, winnings ? formatMoney(s.returnedPence) : formatMoney(s.profitPence, true)),
      h('p', { class: 'muted' }, `${winnings ? 'Stakes included, from' : `${formatMoney(s.stakedPence)} staked on`} ${plural(s.settled, 'bet')}`)),
    installCard(), top, filterBar(shown.length),
    h('div', { class: 'tiles' }, tile('Strike rate', percent(s.strikeRate), `${s.won} of ${s.won + s.lost} won`), tile('Break even', percent(breakEven), 'at your odds'), tile('Return', percent(s.returnOnStake), 'on stake')),
    chips('Chart', CHARTS, (v) => v === ui.chart, (chart) => set({ chart }), { oneRow: true }),
    panel(spread(heading(CHARTS[ui.chart]), button(ui.asTable ? 'Show chart' : 'Show table', () => set({ asTable: !ui.asTable }), { kind: 'text', key: 'table' })), chartBody(shown, breakEven)),
    // Always from every bet: a filtered slice says nothing about the month ahead.
    projectionCard(),
  ];
}

// ---- Bets and Report ----

function betsTab() {
  const { bets } = store;
  const waiting = bets.filter((b) => !isSettled(b));
  const matching = applyFilter(ui.filter, bets, today);
  const settled = matching.filter(isSettled);
  return [
    row(button('Start from a photo', startFromPhoto, { kind: 'filled' }), button('Type in a bet', () => openForm(newDraft(today)))),
    waiting.length > 0 && [heading('Waiting for a result'), waiting.map((b) => settleCard(b, false))],
    !bets.length && panel(empty('No bets yet', "Add your first treble once you've placed it.")),
    bets.some(isSettled) && [heading('Settled'), filterBar(matching.length), settled.length ? settled.map(settledCard) : panel(empty('Nothing matches', 'Try clearing a filter.'))],
  ];
}

function instinctsCard(bets) {
  const found = instincts(bets);
  return panel(heading('Your instincts'),
    found.bands.map((band) => h('div', {},
      spread(h('strong', {}, band.label), h('strong', {}, `${band.won} of ${band.total} won`)),
      h('div', { class: 'track marked' }, h('div', { style: `width:${band.rate * 100}%` }), h('i', { style: `left:${band.impliedRate * 100}%` })),
      small(`Won ${percent(band.rate)}, odds suggested ${percent(band.impliedRate)}`))),
    found.bands.length > 0 && small('The bar is how many won. The white line is what the odds suggested.'),
    found.lines.map((line) => h('p', {}, line)));
}

function reportTab() {
  const { bets } = store;
  const week = weekReport(bets, today);
  const weekCard = week && panel(heading(`Your week, ${dayAndMonth(week.from)} to ${dayAndMonth(week.to)}`), week.lines.map((line) => h('p', {}, line)));
  if (!bets.some(isSettled)) return [weekCard, panel(empty('No report yet', "It's written once a bet has a result."))];
  const shown = applyFilter(ui.filter, bets, today);
  // A projection is about all future betting, so it only appears when nothing is filtered out.
  const sections = writeReport(shown, activeFilters(ui.filter) ? null : project(bets, today));
  return [weekCard, filterBar(shown.length), !sections.length && panel(empty('Nothing to report', 'No matching bets have a result yet.')),
    sections.map((s, i) => [panel(heading(s.title), h('p', {}, s.text.replace(/([+-])£/g, '$1\u2060£'))), i === 0 && instinctsCard(shown)])];
}

// ---- Settings ----

function settings() {
  const { limit } = store.settings;
  let kind = limit?.kind ?? 'STAKED';
  const amount = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: limit ? plainMoney(limit.pence).replace(/\.00$/, '') : '', oninput: () => saveLimit() });
  const saveLimit = () => {
    const pence = parseMoney(amount.value);
    amount.setAttribute('aria-invalid', String(amount.value.trim() !== '' && !pence));
    change(() => store.set('limit', pence ? { pence, kind } : null));
  };
  const kinds = h('div');
  const drawKinds = () => kinds.replaceChildren(chips("Count what I've", { STAKED: 'Staked', LOST: 'Lost' }, (v) => v === kind, (v) => { kind = v; saveLimit(); drawKinds(); }));
  drawKinds();
  const has = store.bets.length > 0;
  return [
    panel(heading('Monthly limit'), small('The Overview shows how much you have left. Picks are hidden once you reach it. Leave it empty for no limit.'), field('Limit', amount, '£'), kinds),
    panel(heading('Your bets'),
      h('p', {}, 'Your bets are saved only on this device. Removing the app or clearing the browser\'s data deletes them, so save a backup now and then.'),
      button('Save a backup', () => saveFile(`betting-tracker-${today}.json`, 'application/json', toBackup(store.bets)), { disabled: !has }),
      button('Restore a backup', restore),
      button('Export to spreadsheet', () => saveFile(`betting-tracker-${today}.csv`, 'text/csv', toCsv(store.bets)), { disabled: !has }),
      small('A backup from the Android app works here too, and the other way round.')),
    aboutLink(),
  ];
}

// ---- Why use this app? ----

/** The quiet way in: on the Overview until there are results, and at the end of Settings. */
const aboutLink = () => button(ABOUT.link, () => (page ? swap('about') : open('about')), { kind: 'text' });

function about() {
  return [
    h('p', { class: 'about-headline' }, ABOUT.headline),
    h('p', {}, ABOUT.intro),
    panel(ABOUT.reasons.map(([title, detail]) => h('div', { class: 'reason' }, h('strong', {}, title), h('p', {}, detail)))),
    panel(heading('Good to know'), ABOUT.goodToKnow.map(small), small(ABOUT.help),
      h('a', { class: 'outlined', href: `tel:${ABOUT.helpline.replaceAll(' ', '')}` }, `Call ${ABOUT.helpline}`)),
  ];
}

// ---- Drawing the page ----

const TABS = { overview: ['Overview', 'chart', overview], bets: ['Bets', 'list', betsTab], report: ['Report', 'report', reportTab] };

const TITLES = { settings: 'Settings', about: ABOUT.link };

function showTab(tab) {
  Object.assign(ui, { tab, selected: null });
  draw();
  scrollTo(0, 0);
}

const iconButton = (name, label, onclick) => h('button', { type: 'button', class: 'icon', 'aria-label': label, 'data-key': label, onclick }, icon(name));

function draw() {
  today = todayHere();
  if (page) {
    const { draft, note } = page;
    const main = h('main', { class: 'stack' });
    const remove = async () => {
      if (await confirm('Delete this bet?', 'It will be removed from your history and charts.', 'Delete') && change(() => store.remove(draft.id), 'Bet deleted')) close();
    };
    app.replaceChildren(
      h('div', { class: 'bar' }, iconButton('back', 'Back', () => history.back()), h('h1', {}, TITLES[page] ?? (draft?.id ? 'Edit bet' : 'Add bet')),
        draft?.id ? iconButton('delete', 'Delete bet', remove) : ''), main);
    if (page === 'settings') main.append(...settings());
    else if (page === 'about') main.append(...about());
    else if (page.reading) main.append(panel(h('div', { role: 'status' }, heading('Reading the slip…')), h('progress', { 'aria-label': 'Reading the slip' }), small('The first time takes longer, because it downloads the slip reader (about 5 MB). Your photo stays on this device.')));
    else drawForm(main, { draft, note, bets: store.bets, today, onSave: (bet) => { if (change(() => store.save(bet), 'Bet saved')) close(); } });
    return;
  }
  const [title, , body] = TABS[ui.tab];
  const focused = document.activeElement?.dataset?.key;
  const scrolls = [...app.querySelectorAll('[data-scroll]')].map((e) => [e.dataset.scroll, e.scrollLeft]);
  app.replaceChildren(
    h('div', { class: 'bar' }, h('h1', {}, title), iconButton('more', 'Settings, backup and more', () => open('settings'))),
    h('main', { class: 'stack' }, body()),
    h('nav', {}, Object.entries(TABS).map(([tab, [label, name]]) =>
      h('button', { type: 'button', 'data-key': `tab:${tab}`, 'aria-current': tab === ui.tab ? 'page' : null, onclick: () => showTab(tab) }, h('span', {}, icon(name)), label))));
  for (const [name, left] of scrolls) {
    const element = app.querySelector(`[data-scroll="${name}"]`);
    if (element) element.scrollLeft = left;
  }
  if (focused) app.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}

/** Leaves a form alone, because redrawing it would lose the person's place. */
const refresh = () => { if (!page) draw(); };

async function fetchPicks() {
  try {
    const reply = await fetch(PICKS, { cache: 'no-cache' });
    if (!reply.ok) return;
    store.set('picks', await reply.json());
    refresh();
  } catch {
    // Offline, or the file is being changed. The last picks are kept.
  }
}

async function watchForUpdates() {
  if (!('serviceWorker' in navigator)) return;
  let asked = false;
  const offer = (worker) => toast('A new version is ready.', { label: 'Update', run: () => { asked = true; worker.postMessage('update'); } });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (asked) location.reload(); });
  const registration = await navigator.serviceWorker.register('sw.js');
  if (registration.waiting) offer(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker.addEventListener('statechange', () => { if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker); });
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) registration.update().catch(() => {}); });
}

function start() {
  try {
    store = new Store(localStorage);
  } catch (error) {
    console.error(error);
    let saved = null;
    try {
      saved = localStorage.getItem('bets.all');
    } catch {
      // The browser blocks saving altogether, as some private windows do.
    }
    app.replaceChildren(h('main', { class: 'stack' }, panel(heading("Your bets couldn't be opened"),
      h('p', {}, saved ? 'Nothing has been changed. Save a copy of the file before you do anything else.' : "This browser isn't letting the app save anything. Try it outside a private window."),
      saved && button('Save a copy', () => saveFile('betting-tracker-damaged.json', 'application/json', saved)))));
    return;
  }
  // A reload forgets which page was open, so forget its step in the history too.
  history.replaceState(null, '');
  draw();
  document.fonts.load('13px Barlow').then(refresh);
  fetchPicks();
  watchForUpdates().catch(console.error);
  addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); installPrompt = event; refresh(); });
  addEventListener('appinstalled', refresh);
  // Another tab changed the bets. Without this, saving here would undo that.
  addEventListener('storage', () => { store.load(); refresh(); });
  let width = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; refresh(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (todayHere() !== today) refresh(); fetchPicks(); } });
}

start();
