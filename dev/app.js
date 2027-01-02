import {
  RECENT, limitMeaning, monthSlip, recentForm, titleViews,
  ABOUT, FIRST_SLIP, FOLDS, FRACTION_BANDS, GOAL, LOOK, LOOKS, NO_FILTER, ODDS_BANDS, ODDS_FORMATS, ODDS_GUIDE, PICK_FILLED_IN, PRESETS, PROJECTION_MINIMUM, RESULTS, ROUGH_ODDS, STATUSES, activeFilters, addDays, aheadLines, applyFilter, breakEvenRate, chanceText, dayAndMonth, figureMeanings, formatDate, formatMoney,
  goalCheck, goalForecast, goalHeadline, goalLines, goalNote, goalRange, goalTakes, inTen, monthYear, MOST_MILESTONES, STOP_LEVEL, goalHistory, goalMilestones, goalProgress, goalReached, lossLevel, lossWords, moveGoal, nextGoal, reachedWords, startAgain, startNow, outsideNote, outsideRules, perPound, rulesReport, shortMoney, yearAhead,
  guideNeed, instincts, isDecided, isPickLogged, isSettled, legGroups, legStrikeRates, limitUsed, losingRuns, paceNote, matchesLeg, moneyLine, monthAndYear, monthName, nextPick, parseMoney, parseOdds,
  percent, pickKey, pickOdds, pickOneIn, plainMoney, plural, profit, profitByPeriod, project, readPicks, returnPence, runLines, runningProfit, showOdds, situation, statusOf,
  strikeRateTrend, summarise, todayHere, weekReport, winningsLines, writeReport,
} from './domain.js';
import { makeHeader } from './header.js';
import { barChart, fanChart, legBars, lineChart, miniBars, miniFan, miniLine, outcomeChart, resultStrip, rulesStrip } from './charts.js';
import { BackupError, Store, readBackup, restoreWarning, toBackup, toCsv } from './store.js';
import { draftFromBet, draftFromPick, draftShowing, draftWithSlip, drawForm, newDraft, oddsKeyboard, slipNote } from './form.js';
import { ReaderError, readPhotos } from './photo.js';
import { add, button, chips, confirm, coverMoney, uncovered, dot, empty, field, h, heading, icon, panel, pointAt, resultPicker, row, small, spread, stepNote, toast } from './ui.js';

const PICKS = 'https://raw.githubusercontent.com/nmeaden/betting-tracker-updates/main/picks.json';
const USUAL_STAKE = 500;

const app = document.getElementById('app');
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(navigator.userAgent);
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

let store;
let today = todayHere();
let installPrompt = null;
/** What is on top of the tabs: null, 'settings', 'about', 'goal', 'goal-rules', one part of the Report, a slip being read, or a bet being typed in. */
let page = null;
const ui = { tab: 'overview', filter: NO_FILTER, chart: 'RUNNING', period: 'WEEK', window: '10', grouping: 'SPORT', asTable: false, selected: null, horizon: '30', ahead: null, outcome: null, figure: null, form: null, openResults: new Set(), showReasons: false, guideOdds: '' };

/** Decimal or fractional odds, as chosen in the settings. */
const format = () => store.settings.oddsFormat ?? 'DECIMAL';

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
const openForm = (typed, note, draft = draftShowing(typed, format())) => open({ draft, note, original: JSON.stringify(draft) });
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
  const top = page?.view ? ui.reportTop : 0;
  page = null;
  draw();
  scrollTo(0, top);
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
      const backup = readBackup(await input.files[0].text());
      if (await confirm('Restore this backup?', restoreWarning(backup, store), 'Restore') && change(() => store.restore(backup), backup.settings ? 'Backup restored' : `${plural(backup.bets.length, 'bet')} restored`)) { showLook(); draw(); }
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
    let wasLookedAt = false;
    try {
      const { slip, left } = await readPhotos(files);
      if (slip) draft = draftWithSlip(draft, slip, store.bets.flatMap((b) => b.legs));
      note = slipNote(slip, draft, left);
      wasLookedAt = true;
    } catch (error) {
      console.error(error);
      note = error instanceof ReaderError ? "The slip reader couldn't start. Check you're online and try again, or type the bet in." : "That picture couldn't be opened, so please type the bet in.";
    }
    // They may have gone back while it was reading.
    if (page !== reading) return;
    draft = draftShowing(draft, format());
    page = { draft, note, wasLookedAt, original: JSON.stringify(draft) };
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
    h('strong', {}, moneyLine(bet, format())),
    bet.confidence != null && h('p', {}, `You're ${bet.confidence}% sure`),
    bet.legs.map((leg, i) => [
      h('hr'), legLine(leg.selection, legDetail([leg.event, leg.market, leg.sport]), leg.odds ? showOdds(leg.odds, format()) : ''),
      showResults && resultPicker(leg.result, `${leg.selection}, leg ${i + 1}`, (result) => setResult(bet, i, result)),
    ]),
    row(button('All won', () => allWon(bet), { kind: 'filled', key: `won:${bet.id}` }),
      !showResults && button('Leg by leg', () => { ui.openResults.add(bet.id); draw(); }, { key: `legs:${bet.id}` })));
}

function settledCard(bet) {
  const sure = bet.confidence == null ? '' : bet.ratedLate ? `. Rated ${bet.confidence}% afterwards.` : `. You were ${bet.confidence}% sure.`;
  return h('button', { type: 'button', class: 'panel', 'data-key': `bet:${bet.id}`, onclick: () => openBet(bet) },
    spread(dot(statusOf(bet), `${formatDate(bet.date, today)}: ${STATUSES[statusOf(bet)]}`), h('b', {}, formatMoney(profit(bet), true))),
    bet.legs.map((leg) => h('span', { class: 'settled-leg' }, h('span', {}, leg.selection), h('span', {}, leg.odds ? showOdds(leg.odds, format()) : ''), dot(leg.result, RESULTS[leg.result]))),
    h('span', { class: 'small' }, moneyLine(bet, format()) + sure));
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
        group('Odds', 'oddsBands', format() === 'FRACTION' ? FRACTION_BANDS : ODDS_BANDS),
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

/** A pick's price is only a typical one, so it never stands alone. Shown as it was written when it can't be read. */
function roughOdds(text) {
  const odds = parseOdds(text);
  return [h('small', { class: 'small' }, 'about'), odds ? showOdds(odds, format()) : text];
}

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
      h('hr'), legLine(leg.selection, legDetail([leg.event, leg.market, leg.start]), roughOdds(leg.odds)),
      ui.showReasons && h('p', {}, `${leg.chance ? `Rated ${leg.chance}% to win. ` : ''}${leg.why}`),
    ]),
    ui.showReasons && pick.note && h('p', {}, pick.note),
    h('hr'), h('p', {}, ROUGH_ODDS),
    row(button('I placed this', () => openForm(draftFromPick(pick, today), PICK_FILLED_IN), { kind: 'filled' }),
      button('Not this one', () => { if (change(() => store.set('skippedPick', pickKey(pick)))) draw(); })));
}

function limitCard() {
  const { limit } = store.settings;
  if (!limit) return null;
  const used = limitUsed(limit, store.bets, today);
  const left = limit.pence - used;
  const share = Math.max(0, Math.min(1, left / limit.pence));
  const ring = (kind, part) => part > 0 && h('circle', { class: kind, cx: 38, cy: 38, r: 33.5, pathLength: 100, 'stroke-dasharray': `${part * 100} 100` });
  return panel(
    h('div', { class: 'limit' },
      // Rounded up, so a little left never looks like none.
      h('div', { class: `ring${left > 0 ? '' : ' over'}` }, h('svg', { viewBox: '0 0 76 76', width: 76, height: 76, 'aria-hidden': 'true' }, ring('grid', 1), ring('left', share)), h('b', {}, `${Math.ceil(share * 100)}%`)),
      h('div', {}, heading(left > 0 ? `${formatMoney(left)} left for ${monthName(today)}` : `You've reached your limit for ${monthName(today)}`),
        small(`${formatMoney(used)} ${limit.kind === 'STAKED' ? 'staked' : 'lost'} of your ${formatMoney(limit.pence)} limit.${left > 0 ? '' : ' Picks are hidden until next month.'}`))),
    small(limitMeaning(limit.kind, today)));
}

/** The last five results as tiles. Tapping one shows the bet underneath. */
function formCard() {
  const form = recentForm(store.bets);
  const bet = form.find((b) => b.id === ui.form);
  return form.length > 0 && panel(
    h('div', { class: 'form-row' }, heading(RECENT.title), h('div', { class: 'form-tiles', role: 'group', 'aria-label': RECENT.title }, form.map((b) => {
      const status = statusOf(b);
      return h('button', { type: 'button', class: `form-tile ${status.toLowerCase()}`, 'data-key': `form:${b.id}`, 'aria-label': `${STATUSES[status]}, ${formatDate(b.date, today)}`, 'aria-expanded': String(b.id === ui.form), onclick: () => set({ form: b.id === ui.form ? null : b.id }) },
        h('span', {}, STATUSES[status][0]));
    }))),
    bet ? [h('hr'), spread(h('strong', {}, `${formatDate(bet.date, today)}: ${formatMoney(profit(bet), true)}`), button('Edit bet', () => openBet(bet), { kind: 'text' })),
      bet.legs.map((l) => h('div', { class: 'leg' }, h('div', {}, l.selection), dot(l.result, RESULTS[l.result])))] : small(RECENT.note));
}

const CHARTS = { RUNNING: 'Running profit', PERIOD: 'Profit by period', STRIKE: 'Strike rate', LEGS: 'Leg results' };
const PERIODS = { DAY: 'Day', WEEK: 'Week', MONTH: 'Month' };
const WINDOWS = { 10: 'Last 10 bets', 30: 'Last 30 bets', ALL: 'All so far' };
const GROUPINGS = { SPORT: 'By sport', MARKET: 'By market' };

const pounds = (value) => formatMoney(Math.round(value * 100), true);
const axisPounds = (value) => formatMoney(Math.round(value * 100)).replace(/\.00$/, '');
const wholePercent = (value) => `${Math.round(value)}%`;
/** The marker for a day on a chart, its key, and the words for it once the day is picked. */
function outsideMarks() {
  const marks = outsideRules(store.settings.goal, store.bets);
  const of = (point) => (point.bets ?? []).filter((b) => marks.has(b.id)).map((b) => marks.get(b.id));
  const blip = (point) => { const found = of(point); return found.length ? (found.some((n) => n > 0) ? 'after' : 'outside') : null; };
  return {
    marks, blip, note: (bet) => marks.has(bet.id) && small(outsideNote(marks.get(bet.id))), notes: (point) => of(point).map(outsideNote),
    /** `points` are the ones drawn, so nothing is explained that isn't there. */
    keys: (points) => { const kinds = points.map(blip); return [kinds.includes('outside') && ['broke', 'Outside your rules'], kinds.includes('after') && ['after', 'Outside, after a loss']].filter(Boolean); },
  };
}
const table = (rows, label) => h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, h('span', { class: 'hidden' }, 'Period')), h('th', {}, label))),
  h('tbody', {}, rows.map(([name, value]) => h('tr', {}, h('td', {}, name), h('td', {}, value)))));

function datedChart(points, name, format, label, needs, chart) {
  if (!points.length) return empty('Nothing to chart', needs ? `This needs ${needs} won or lost bets.` : 'No matching bets have a result yet.');
  if (ui.asTable) return table([...points].reverse().map((p) => [name(p.date), format(p.value)]), label);
  const outside = outsideMarks();
  const box = h('div', { class: 'stack' });
  const width = Math.max(240, Math.min(innerWidth, 640) - 64);
  const fill = () => {
    const point = ui.selected === null ? null : points[ui.selected];
    // Only the detail and the drawing change while a finger is moving, so the page doesn't jump.
    box.replaceChildren(chart(width, (i) => { if (i !== ui.selected) { ui.selected = i; fill(); } }),
      ...(point ? [
        h('div', {}, h('div', { class: 'big' }, format(point.value)), h('p', { class: 'muted' }, `${label}, ${name(point.date)}`)),
        ...point.bets.map((bet) => spread(dot(statusOf(bet), `${formatDate(bet.date, today)}: ${formatMoney(profit(bet), true)}`), button('Edit bet', () => openBet(bet), { kind: 'text' }))),
        ...point.bets.map((bet) => outside.note(bet)).filter(Boolean),
      ] : [small('Tap or drag across the chart for details.')]));
  };
  fill();
  return box;
}

function chartBody(shown, breakEven) {
  const day = (date) => formatDate(date, today);
  if (ui.chart === 'RUNNING') {
    const points = runningProfit(shown);
    const outside = outsideMarks();
    const marked = outside.keys(points);
    return [datedChart(points, day, pounds, 'Total profit', null, (width, pick) =>
      lineChart(width, points, axisPounds, ui.selected, pick, `Running profit, now ${pounds(points.at(-1).value)}`, { blip: outside.blip })), !ui.asTable && marked.length > 0 && keys(...marked)];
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
  const column = (label, e) => h('div', {}, small(label), h('div', { class: 'big' }, formatMoney(e.expectedPence, true)), small(keepSigns(`Likely ${formatMoney(e.lowPence, true)} to ${formatMoney(e.highPence, true)}`)));
  return panel(heading('Projection'), row(column('Next 30 days', p.next30Days), column("This month's finish", p.thisMonth)),
    small(keepSigns(`${paceNote(p)}, as in your last ${plural(p.basedOn, 'bet')}. Normal for your odds over 30 days: ${formatMoney(p.next30Days.oddsPence, true)}.`)));
}

function overview() {
  const { bets } = store;
  const waiting = bets.filter((b) => !isSettled(b));
  const top = [
    waiting[0] && settleCard(waiting[0], true),
    waiting.length > 1 && button(`${plural(waiting.length - 1, 'bet')} more waiting`, () => showTab('bets')),
    uncovered(pickCard), limitCard(),
  ];
  if (!bets.some(isSettled)) return [installCard(), goalInvite(), goalCard(), top, panel(empty('Nothing to chart yet', 'Your numbers start once a bet has a result.'), !bets.length && button(FIRST_SLIP.show, () => setGuiding(true))), aboutLink()];
  const shown = applyFilter(ui.filter, bets, today);
  const s = summarise(shown);
  const breakEven = breakEvenRate(shown);
  const winnings = store.settings.headline === 'WINNINGS';
  const meanings = figureMeanings(s, breakEven);
  const figure = (i, label, value, detail) => h('button', {
    type: 'button', class: `panel tile${ui.figure === i ? ' open' : ''}`, 'data-key': `figure:${i}`, 'aria-expanded': String(ui.figure === i), onclick: () => set({ figure: ui.figure === i ? null : i }),
  }, h('span', { class: 'small' }, label), h('span', { class: 'big' }, value), h('span', { class: 'small' }, detail));
  return [
    // First, so people know it's there to set up.
    goalInvite(),
    h('header', { class: 'headline' }, chips('Headline', { PROFIT: 'Total profit', WINNINGS: 'Total winnings' }, (v) => (v === 'WINNINGS') === winnings, (v) => { if (change(() => store.set('headline', v))) draw(); }, { oneRow: true }),
      h('div', { class: 'hero' }, winnings ? formatMoney(s.returnedPence) : formatMoney(s.profitPence, true)),
      h('p', { class: 'muted lines' }, winnings ? winningsLines(shown).join('\n') : `${formatMoney(s.stakedPence)} staked on ${plural(s.settled, 'bet')}`)),
    installCard(), goalCard(), formCard(), top, filterBar(shown.length),
    h('div', { class: 'tiles' }, figure(0, 'Strike rate', percent(s.strikeRate), `${s.won} of ${s.won + s.lost} won`), figure(1, 'Break even', percent(breakEven), 'at your odds'), figure(2, 'Return', percent(s.returnOnStake), 'on stake'),
      ui.figure != null && h('p', { class: 'panel meaning', role: 'status' }, meanings[ui.figure])),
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
    small(FIRST_SLIP.misread),
    waiting.length > 0 && [heading('Waiting for a result'), waiting.map((b) => settleCard(b, false))],
    !bets.length && panel(empty('No bets yet', "Add your first bet once you've placed it.")),
    bets.some(isSettled) && [heading('Settled'), filterBar(matching.length), settled.length ? settled.map(settledCard) : panel(empty('Nothing matches', 'Try clearing a filter.'))],
  ];
}

/** The chart's colours in a word or two each, in place of an explanation. */
const keys = (...items) => h('div', { class: 'keys' }, items.map(([kind, text]) => h('span', { class: `key ${kind}` }, text)));
/** One block per bet, with what the colours and direction mean. */
const strip = (results, label) => [keys(['up', 'Won'], ['down', 'Lost']), resultStrip(chartWidth(), results, label)];

/** A bar with a line for what was expected. */
const markedBar = (name, value, rate, expected) => h('div', {}, spread(h('strong', {}, name), h('strong', {}, value)),
  h('div', { class: 'track marked' }, h('div', { style: `width:${rate * 100}%` }), h('i', { style: `left:${expected * 100}%` })));
const markedKeys = () => keys(['up', 'Won'], ['mark', 'Normal for the odds']);

const instinctsCards = (found) => found.bands.length > 0 && panel(heading('Do your surer bets win more?'), markedKeys(),
  found.bands.map((band) => markedBar(band.label, `${band.won} of ${band.total}`, band.rate, band.impliedRate)));

const chartWidth = () => Math.max(240, Math.min(innerWidth, 640) - 64);

/** Redraws only this chart and its detail while a finger is moving, so the page doesn't jump. */
function live(key, content) {
  const box = h('div', { class: 'stack' });
  const fill = () => box.replaceChildren(...content(ui[key], (i) => { if (i !== ui[key]) { ui[key] = i; fill(); } }).filter(Boolean));
  fill();
  return box;
}

/** A word joiner keeps the sign on the same line as its amount. */
const keepSigns = (text) => text.replace(/([+-])£/g, '$1\u2060£');
const detail = (title, ...lines) => h('div', { class: 'chart-detail' }, h('div', { class: 'big' }, keepSigns(title)), lines.map((line) => h('p', { class: 'muted' }, keepSigns(line))));

/** Profit so far and where it could go over `length` days, with what it shows for the day picked. `goal` adds a line to reach, and the day it's forecast for. */
function fanBox(p, length, { back = Math.max(14, length), step = 1, goal = null, line = runningProfit(store.bets), name = 'Total profit' } = {}) {
  const from = addDays(today, -back);
  const history = line.filter((x) => x.date <= today);
  const total = history.at(-1)?.value ?? 0;
  const start = history.filter((x) => x.date <= from).at(-1);
  const past = [...(start ? [{ ...start, date: from, bets: [] }] : []), ...history.filter((x) => x.date > from && x.date < today)];
  if (!past.length) past.push({ date: addDays(today, -1), value: 0 });
  const plus = (pence) => total + pence / 100;
  const ahead = Array.from({ length: Math.ceil(length / step) + 1 }, (_, i) => {
    const day = Math.min(length, i * step);
    const e = p.estimate(day);
    return { date: addDays(today, day), value: plus(e.expectedPence), odds: plus(e.oddsPence), outer: [plus(e.lowPence), plus(e.highPence)], inner: [plus(e.innerLowPence), plus(e.innerHighPence)], estimate: e };
  });
  // Today's own bets belong to the point the line has reached.
  ahead[0].bets = history.at(-1)?.date === today ? history.at(-1).bets : [];
  const points = [...past, ...ahead];
  const now = past.length;
  const outside = outsideMarks();
  const last = ahead.at(-1);
  const range = ([low, high]) => `${pounds(low)} to ${pounds(high)}`;

  return live('ahead', (selected, pick) => {
    const point = points[selected ?? points.length - 1];
    const e = point.estimate;
    return [
      fanChart(chartWidth(), points, now, axisPounds, selected, pick, `${goal ? `${goal.label}. ` : ''}${name}, ${pounds(total)} now ${pounds(last.value)} by ${formatDate(last.date, today)} at your win rate, or ${pounds(last.odds)} at the rate normal for your odds`, goal, outside.blip),
      keys(['past', 'So far'], ['mid', 'At your win rate'], ['odds', 'Normal for your odds'], ['inner', 'Most likely'], ['outer', 'Likely'], ...outside.keys(points.slice(0, now + 1))),
      e?.bets ? detail(`${pounds(point.value)} at your win rate`, `Likely ${range(point.outer)} on ${goal ? formatDate(point.date, today) : dayAndMonth(point.date)}.`, `Normal for your odds: ${pounds(point.odds)}.`)
        : detail(pounds(point.value), `${name}, ${formatDate(point.date, today)}`, ...outside.notes(point)),
    ];
  });
}

/** Zero sits a third of the way along, so that being below the start shows as plainly as being above it. */
function goalBar(goal, progress) {
  const zero = 100 / 3;
  const width = progress < 0 ? Math.min(zero, (-progress / (goal.pence / 2)) * zero) : Math.min(100 - zero, (progress / goal.pence) * (100 - zero));
  return h('div', { class: 'track from-zero' }, h('div', { class: progress < 0 ? 'down' : '', style: `left:${progress < 0 ? zero - width : zero}%;width:${width}%` }), h('i', { style: `left:${zero}%` }));
}

const fact = (label, value) => h('div', { class: 'spread fact' }, h('span', { class: 'muted' }, label), h('strong', {}, value));

function outlookCards(p) {
  const days = { 7: 7, 30: 30, MONTH: p.daysLeft };
  const horizons = { 7: '7 days', 30: '30 days', ...(p.daysLeft > 0 && { MONTH: `Rest of ${monthName(today)}` }) };
  const chosen = horizons[ui.horizon] ? ui.horizon : '30';
  const length = days[chosen];
  const picker = chips('How far ahead', horizons, (v) => v === chosen, (horizon) => set({ horizon, ahead: null, outcome: null }), { oneRow: true });
  const end = p.estimate(length);
  if (!end.bets) return panel(heading('Where this could go'), picker, h('p', {}, "You haven't placed a bet lately, so there's nothing to look ahead to."));

  // Leaves out numbers of wins that would hardly ever happen.
  const outcomes = end.outcomes.filter((o) => o.chance >= 0.005);
  const needed = end.outcomes.find((o) => o.profitPence > 0);
  const bars = live('outcome', (selected, pick) => {
    const o = outcomes[selected];
    return [
      outcomeChart(chartWidth(), outcomes, o ? selected : null, pick, `Chance of each number of wins from ${plural(end.bets, 'bet')}`),
      keys(['down', 'You lose money'], ['up', 'You make money']),
      o ? detail(`${plural(o.wins, 'win')}: ${formatMoney(o.profitPence, true)}`, `${percent(o.chance)} chance`) : small('Tap a bar for its profit or loss.'),
    ];
  });

  return [
    panel(heading('Your total from here'), picker, h('div', { class: 'steady' }, fanBox(p, length))),
    panel(heading(`Wins from your next ${plural(end.bets, 'bet')}`), small(`${paceNote(p)}.`), bars,
      h('p', {}, `At your win rate: about ${Math.round(end.bets * p.strikeRate)}. Normal for your odds: about ${Math.round(end.bets * p.oddsRate)}. ${needed ? `You need ${needed.wins} to make money.` : "Even winning them all wouldn't make money."}`)),
    panel(heading("How it's worked out"),
      fact(`Won in your last ${plural(p.basedOn, 'bet')}`, `${p.won} (${percent(p.strikeRate)})`),
      fact('Normal win rate for your odds', percent(p.oddsRate)),
      fact('Your average stake', formatMoney(p.stakePence)),
      fact('Bets you place a day', p.perDay.toFixed(1)),
      small("The normal rate allows for the bookmaker's cut, about 5% a leg. Results usually drift towards it as you place more bets.")),
  ];
}

function runsCards(r) {
  const won = r.results.filter((x) => x.won).length;
  const results = plural(r.results.length, 'result');
  return [
    panel(heading(`Your last ${results}`), strip(r.results, `Your last ${results}, ${won} won`), r.results.length > 20 && spread(small('Oldest'), small('Newest'))),
    panel(heading('Chance of losing this many in a row'), small('Or more, in any 30 bets at your odds.'),
      r.rows.map((x) => h('div', { class: 'leg-bar' },
        spread(h('span', {}, `${x.length} in a row${x.isCurrent ? ' (you now)' : ''}`), h('strong', {}, chanceText(x.chance))),
        h('div', { class: `track plain${x.isCurrent ? ' current' : ''}` }, h('div', { style: `width:${x.chance * 100}%` })))))];
}

/** Sports or markets, each against what its odds expected. */
const legsCard = (section, groups) => section && panel(heading(section.title), markedKeys(),
  groups.map((g) => markedBar(g.name, `${g.won} of ${g.total}`, g.rate, g.expected / g.total)));

const sectionCard = (s) => panel(heading(s.title), h('p', {}, keepSigns(s.text)));
const wholePounds = (pence) => axisPounds(Math.round(pence / 100)).replace(/^(?=£[1-9])/, '+');
const muted = (text) => h('p', { class: 'muted' }, text);

/**
 * The parts of the Report. Each is a tile with its answer and a small picture, and opens as a page of its own.
 * A part without a `body` is waiting for more results. The projection, losing runs and last week always cover every bet.
 */
function reportParts() {
  const { bets } = store;
  const shown = applyFilter(ui.filter, bets, today);
  const sections = Object.fromEntries(writeReport(shown).map((s) => [s.id, s]));
  const cards = (...ids) => ids.map((id) => sections[id] && sectionCard(sections[id]));
  const filtered = activeFilters(ui.filter) > 0;
  const every = filtered ? 'From all your bets' : null;
  const decided = shown.filter(isDecided).length;
  const waiting = (count) => ({ answer: 'Not yet', note: `Needs ${plural(PROJECTION_MINIMUM - count, 'more result')}` });
  const parts = [];

  const week = weekReport(bets, today);
  if (week) {
    const settled = bets.filter((b) => b.date >= week.from && b.date <= week.to && isSettled(b)).sort((a, b) => (a.date < b.date ? -1 : 1));
    const made = settled.reduce((all, b) => all + profit(b), 0);
    parts.push({
      id: 'week', title: 'How was my week?', wide: true, answer: settled.length ? formatMoney(made, true) : 'No results', note: `${dayAndMonth(week.from)} to ${dayAndMonth(week.to)}`,
      picture: (w) => resultStrip(w, settled.filter(isDecided).map((b) => ({ won: statusOf(b) === 'WON' })), '', 7),
      lead: week.lines,
      body: () => settled.some(isDecided) && panel(heading("That week's bets"), strip(settled.filter(isDecided).map((b) => ({ won: statusOf(b) === 'WON' })), plural(settled.length, 'settled bet'))),
    });
  }

  const totals = runningProfit(shown);
  const outside = outsideMarks();
  const marked = outside.keys(totals);
  parts.push(totals.length ? {
    id: 'money', title: 'How am I doing?', answer: pounds(totals.at(-1).value), note: `${plural(summarise(shown).settled, 'settled bet')}`,
    picture: (w) => miniLine(w, totals.map((x) => x.value)),
    lead: [sections.stand.text, situation(shown)].filter(Boolean),
    body: () => [panel(heading('Your profit over time'), live('selected', (selected, pick) => [
      lineChart(chartWidth(), totals, axisPounds, selected, pick, `Running profit, now ${pounds(totals.at(-1).value)}`, { blip: outside.blip }),
      marked.length > 0 && keys(...marked),
      selected == null ? small('Tap the chart to see any day.') : detail(pounds(totals[selected].value), `Total profit, ${formatDate(totals[selected].date, today)}`, ...outside.notes(totals[selected])),
    ])), cards('form', 'early')],
  } : { id: 'money', title: 'How am I doing?', answer: 'No results', note: 'Nothing matches the filter' });

  const p = project(bets, today);
  const allDecided = bets.filter(isDecided).length;
  if (p) {
    const total = bets.reduce((all, b) => all + profit(b), 0);
    const e = p.next30Days;
    parts.push({
      id: 'ahead', title: 'Where could this go?', answer: e.bets ? `${wholePounds(total + e.lowPence)} to ${wholePounds(total + e.highPence)}` : 'No recent bets', note: `${paceNote(p)}, in 30 days`, long: true,
      picture: (w) => miniFan(w, runningProfit(bets).slice(-15).map((x) => x.value), Array.from({ length: 7 }, (_, i) => p.estimate(i * 5)).map((x) => [x.lowPence, x.highPence].map((v) => (total + v) / 100))),
      lead: e.bets ? aheadLines(total, p) : [],
      body: () => outlookCards(p),
    });
  } else parts.push({ id: 'ahead', title: 'Where could this go?', ...waiting(allDecided) });

  const r = losingRuns(bets, today);
  parts.push(r ? {
    id: 'runs', title: r.current >= 2 ? 'Is this run normal?' : "What's a normal run?", note: every ?? (r.current >= 2 ? `${r.current} losses in a row` : 'Or more, in any 30 bets'),
    answer: r.current < 2 ? plural(r.usual, 'loss').replace('losss', 'losses') : r.chance >= 0.5 ? "Yes, it's normal" : r.chance >= 0.1 ? 'Longer than usual' : 'No, it\'s rare',
    picture: (w) => resultStrip(w, r.results.slice(-15), '', 15),
    lead: runLines(r),
    body: () => [runsCards(r), cards('losses')],
  } : { id: 'runs', title: 'Is this run normal?', ...waiting(allDecided) });

  const legs = shown.filter(isDecided).flatMap((b) => b.legs);
  const best = sections.sports?.best;
  const bySport = legStrikeRates(legs, (l) => l.sport);
  parts.push(sections.sports ? {
    id: 'best', title: 'What am I best at?', answer: best ?? 'Too soon to say', note: best ? 'Best compared with its odds' : 'Needs more bets in more sports',
    picture: (w) => miniBars(w, bySport.slice(0, 4).map((g) => g.rate)),
    lead: [sections.sports.text],
    body: () => [legsCard(sections.sports, legGroups(shown, (l) => l.sport)), legsCard(sections.markets, legGroups(shown, (l) => l.market))],
  } : { id: 'best', title: 'What am I best at?', ...(decided < PROJECTION_MINIMUM ? waiting(decided) : { answer: 'Not yet', note: 'Needs legs with their own odds' }) });

  const s = summarise(shown);
  parts.push(sections.luck ? {
    id: 'luck', title: 'Is it luck or skill?', answer: sections.luck.couldBeLuck ? 'Could be luck' : 'Unlikely to be luck', note: `You win ${percent(s.strikeRate)}, you need ${percent(breakEvenRate(shown))}`,
    picture: (w) => miniBars(w, [s.strikeRate, breakEvenRate(shown)], true),
    lead: [sections.luck.text],
    body: () => panel(heading('How often you win'),
      [['You win', s.strikeRate, ''], ['Needed to come out level', breakEvenRate(shown), ' level']].map(([name, rate, kind]) => h('div', { class: 'leg-bar' }, spread(h('span', {}, name), h('strong', {}, percent(rate))), h('div', { class: `track${kind}` }, h('div', { style: `width:${rate * 100}%` }))))),
  } : { id: 'luck', title: 'Is it luck or skill?', ...waiting(decided) });

  const gut = instincts(shown);
  parts.push({
    id: 'gut', title: 'Can I trust my gut?', wide: !week, answer: gut.verdict, note: gut.bands.length ? `From ${plural(gut.rated, 'rated bet')}` : `${gut.rated} of 10 rated bets so far`,
    picture: gut.bands.length ? (w) => miniBars(w, gut.bands.slice(-4).map((x) => x.rate)) : (w) => miniBars(w, [gut.rated / 10]),
    lead: gut.lines,
    body: () => instinctsCards(gut),
  });

  const { goal } = store.settings;
  if (goal && !goal.isPaused) {
    const rules = rulesReport(goal, bets, shown);
    const title = 'Did I keep to my rules?';
    parts.push(rules.kinds.length ? {
      id: 'rules', title, wide: true, answer: rules.count ? `${rules.count} outside` : 'All inside', note: `Of ${plural(rules.kinds.length, 'bet')} since your goal`,
      picture: (w) => rulesStrip(w, rules.kinds), lead: rules.lines, body: () => rulesCards(rules),
    } : { id: 'rules', title, wide: true, answer: 'Not yet', note: 'No bets since you set your goal' });
  }
  return parts;
}

function rulesCards(rules) {
  const has = (kind) => rules.kinds.includes(kind);
  const rows = [['Settled bets', (s) => String(s.settled)], ['Won', (s) => String(s.won)], ['Profit', (s) => formatMoney(s.profitPence, true)], ['For each £1 staked', perPound]];
  return [
    panel(heading('Your latest bets'), rulesStrip(chartWidth(), rules.kinds, rules.lines[0]),
      keys(...[has('inside') && ['inside', 'Inside your rules'], has('outside') && ['broke', 'Outside your rules'], has('after') && ['after', 'Outside, after a loss']].filter(Boolean))),
    rules.outside.settled > 0 && panel(heading("How they've done"),
      h('table', { class: 'chances' }, h('thead', {}, h('tr', {}, h('th', {}, h('span', { class: 'hidden' }, 'Figure')), h('th', { scope: 'col' }, 'Inside your rules'), h('th', { scope: 'col' }, 'Outside them'))),
        h('tbody', {}, rows.map(([name, of]) => h('tr', {}, h('th', { scope: 'row' }, name), [rules.inside, rules.outside].map((x) => h('td', {}, keepSigns(of(x))))))))),
    rules.afterCount > 0 && panel(heading('Outside your rules, after a loss'),
      fact('After 1 loss', String(rules.afterCount - rules.runCount)), fact('After 2 or more in a row', String(rules.runCount)), rules.after.settled > 0 && fact('Profit from those', formatMoney(rules.after.profitPence, true))),
  ].filter(Boolean);
}

function reportTab() {
  const { bets } = store;
  if (!bets.some(isSettled)) return [panel(empty('No report yet', "It's written once a bet has a result."))];
  const half = (Math.min(innerWidth, 640) - 32 - 12) / 2 - 28;
  const tile = (part) => h(part.body ? 'button' : 'div', {
    ...(part.body && { type: 'button', 'data-key': `part:${part.id}`, onclick: () => { ui.reportTop = scrollY; Object.assign(ui, { selected: null, ahead: null, outcome: null }); open({ view: part.id }); } }),
    class: `panel answer${part.wide ? ' wide' : ''}${part.body ? '' : ' waiting'}`,
  }, h('span', { class: 'question' }, part.title), h('span', { class: `big${part.long ? ' long' : ''}` }, part.answer), h('span', { class: 'small' }, part.note),
  part.picture && h('span', { class: 'picture', 'aria-hidden': 'true' }, part.picture(half)));
  return [h('div', { class: 'answers' }, reportParts().map(tile)), filterBar(applyFilter(ui.filter, bets, today).length)];
}

/** One part on a page of its own, with the next one to carry on to. */
function reportPage(view) {
  const parts = reportParts().filter((x) => x.body);
  const i = Math.max(0, parts.findIndex((x) => x.id === view));
  const part = parts[i];
  const next = parts[(i + 1) % parts.length];
  return {
    title: part.title,
    body: [h('header', { class: 'headline' }, h('div', { class: `hero${part.long || part.answer.length > 9 ? ' long' : ''}` }, part.answer), muted(part.note), part.lead?.map((line) => h('p', {}, keepSigns(line)))), part.body(),
      next !== part && h('button', { type: 'button', class: 'panel next', onclick: () => { Object.assign(ui, { selected: null, ahead: null, outcome: null }); swap({ view: next.id }); } }, h('span', { class: 'small' }, 'Next'), h('span', { class: 'question' }, next.title))],
  };
}

// ---- The long-term goal ----

/** Says once that the goal was reached, or that there's been another drop. It waits while a page is open. */
async function checkGoal() {
  const { goal, notice } = goalCheck(store.settings.goal, store.bets);
  if (goal === store.settings.goal || page || document.querySelector('dialog')) return;
  if (!change(() => store.set('goal', goal)) || !notice) return;
  const progress = goalProgress(goal, store.bets);
  if (notice === 'REACHED') {
    const { title, text } = reachedWords(goal, progress);
    if (await confirm(title, text, 'Choose', 'Not now') && !page) { ui.ahead = null; open('goal'); }
  } else {
    const { title, text, isStop } = lossWords(goal, progress);
    await confirm(title, isStop ? `${text} ${ABOUT.help} Call ${ABOUT.helpline}.` : text, 'OK', null);
  }
}

/** The goal on the Overview. Days without a bet are never counted against anyone here. */
function goalCard() {
  const { goal } = store.settings;
  if (!goal) return null;
  const f = goal.isPaused ? null : goalForecast(goal, store.bets, today);
  const total = goalProgress(goal, store.bets);
  return h('button', { type: 'button', class: 'panel', 'data-key': 'goal', onclick: () => { ui.ahead = null; open('goal'); } },
    spread(heading(GOAL.title), h('strong', {}, `${shortMoney(Math.round(total / 100) * 100)} of ${shortMoney(goal.pence)}`)),
    goalBar(goal, total), f && total < 0 && h('p', {}, lossLevel(goal, total) >= STOP_LEVEL ? lossWords(goal, total).title : `${GOAL.below}.`),
    small(f ? goalNote(goal, f, today) : 'Paused.'));
}

const goalInvite = () => !store.settings.goal && panel(heading('Long-term goal'), small(GOAL.invite), button(GOAL.set, () => open('goal-rules')));

function goalPage() {
  const { goal } = store.settings;
  const edit = () => swap('goal-rules');
  const broken = [...outsideRules(goal, store.bets).values()];
  const progress = goalProgress(goal, store.bets);
  const reached = goalReached(goal, store.bets);
  const hits = [...(goal.hits ?? []), ...(reached ? [{ pence: goal.pence, date: reached }] : [])];
  const reachedCount = hits.length;
  const day = (date) => formatDate(date, today);
  const milestones = goalMilestones(goal, store.bets);
  const sofar = panel(spread(heading('So far'), h('strong', {}, `${shortMoney(progress)} of ${shortMoney(goal.pence)}`)), goalBar(goal, progress),
    !goal.isPaused && small(GOAL.everyTenth(goal)),
    milestones.map((x) => fact(`${shortMoney(x.pence)} milestone`, x.date ? day(x.date) : 'Not yet')),
    button('Change goal or milestones', edit, { key: 'change-goal' }));
  const record = panel(heading('Altogether'), fact('Goals reached', String(reachedCount)), hits.slice(-5).map((x) => fact(`${shortMoney(x.pence)} goal`, day(x.date))),
    fact('All your bets', formatMoney(store.bets.reduce((all, b) => all + profit(b), 0), true)));
  const loss = progress < 0 && lossWords(goal, progress);
  const stop = loss?.isStop && panel(heading(loss.title), h('p', {}, loss.text), small(ABOUT.help), h('a', { class: 'outlined', href: `tel:${ABOUT.helpline.replaceAll(' ', '')}` }, `Call ${ABOUT.helpline}`));
  const choices = reached && panel(heading('What next?'), h('p', {}, GOAL.next),
    button('Move my goal higher', () => { ui.movesGoal = true; edit(); }, { key: 'move' }),
    button('Start again from £0', () => { if (change(() => store.set('goal', startAgain(goal, store.bets, today)), 'Started again from £0')) draw(); }, { key: 'again' }));
  const rules = panel(spread(heading('Your rules'), button('Change', edit, { kind: 'text', key: 'change-rules' })),
    fact('Biggest stake', shortMoney(goal.stakePence)), fact('Bet type', FOLDS[goal.folds ?? 'ANY']),
    goal.lowWinPence != null && fact('Smallest win', shortMoney(goal.lowWinPence)), goal.highWinPence != null && fact('Biggest win', shortMoney(goal.highWinPence)),
    broken.length > 0 && fact('Bets outside them', String(broken.length)), broken.length > 0 && fact('Of those, after a loss', String(broken.filter((n) => n > 0).length)));
  const pause = button(goal.isPaused ? 'Carry on with this goal' : 'Pause this goal', () => { if (change(() => store.set('goal', { ...goal, isPaused: !goal.isPaused }))) draw(); }, { key: 'pause' });
  const remove = button('Remove this goal', async () => {
    if (await confirm('Remove this goal?', `Your bets stay as they are.${reachedCount ? ' The count of goals you\'ve reached goes too.' : ''}`, 'Remove') && change(() => store.set('goal', null), 'Goal removed')) close();
  }, { kind: 'text' });
  const top = (title, lines, tag) => h('header', { class: 'headline' }, tag && h('span', { class: 'tag' }, tag), h('div', { class: 'hero long' }, title), muted(lines[0]), lines.slice(1).map((line) => h('p', {}, keepSigns(line))));
  if (goal.isPaused) return [top('Paused', [`For ${shortMoney(goal.pence)} profit`, GOAL.paused]), sofar, rules, record, pause, remove];

  const f = goalForecast(goal, store.bets, today);
  const isAhead = ['ON', 'FAR', 'OFF'].includes(f.state);
  const head = top(goalHeadline(goal, f, today), goalLines(goal, f), progress < 0 ? GOAL.below : isAhead && f.p.isEarly && `Rough guess, only ${plural(f.p.basedOn, 'result')}`);
  if (!isAhead) return [head, stop, choices, sofar, rules, record, pause, remove];

  const length = f.days ? Math.max(180, Math.round(f.days * 1.25)) : 365;
  const { good, bad } = f.state === 'OFF' ? {} : goalRange(goal, f);
  const when = (days, otherwise) => (days ? monthYear(addDays(today, days)) : otherwise);
  const { yours, normal } = yearAhead(goal, f);
  return [head, stop, sofar,
    panel(heading('Your path from here'), h('div', { class: 'steady' }, fanBox(f.p, length, { back: Math.max(14, Math.floor(length / 3)), step: Math.ceil(length / 60), line: goalHistory(goal, store.bets), ...(goal.start && { name: 'Profit since you started' }), goal: { value: goal.pence / 100, label: `${shortMoney(goal.pence)} goal`, date: f.days && addDays(today, f.days) } }))),
    f.state !== 'OFF' && panel(heading('When you could get there'),
      fact('If results go well', when(good, 'Over 3 years')), fact('At your current win rate', when(f.days, 'Over 3 years')), fact('If results go badly', when(bad, 'You may never'))),
    panel(heading('Chances over the next year'),
      h('table', { class: 'chances' }, h('thead', {}, h('tr', {}, h('th', {}, h('span', { class: 'hidden' }, 'What could happen')), h('th', { scope: 'col' }, 'At your win rate'), h('th', { scope: 'col' }, 'Normal for your odds'))),
        h('tbody', {}, [[`Reach ${shortMoney(goal.pence)}`, 'reach'], ['Be down', 'down']].map(([name, key]) => h('tr', {}, h('th', { scope: 'row' }, name), [yours, normal].map((x) => h('td', {}, inTen(x[key]))))))),
      small(GOAL.never)),
    rules, record, pause, remove];
}

function goalRules() {
  const { goal } = store.settings;
  const shown = (pence) => (pence == null ? '' : plainMoney(pence).replace(/\.00$/, ''));
  let folds = goal ? goal.folds ?? 'ANY' : 3;
  const input = (pence) => h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: shown(pence), oninput: () => refresh() });
  const isMoving = goal && ui.movesGoal;
  ui.movesGoal = false;
  const [target, stake, low, high, every] = [isMoving ? nextGoal(goal) : goal?.pence, goal?.stakePence, goal?.lowWinPence, goal?.highWinPence, goal?.milestonePence].map(input);
  const total = store.bets.reduce((all, b) => all + profit(b), 0);
  let fromNow = false;
  const starts = h('div');
  const drawStarts = () => starts.replaceChildren(chips('Start from', { TOTAL: `My total now, ${formatMoney(total, true)}`, NOW: '£0' }, (v) => (v === 'NOW') === fromNow, (v) => { fromNow = v === 'NOW'; drawStarts(); }));
  const problem = h('p', { class: 'error', role: 'alert' });
  const takes = h('p', {});
  const kinds = h('div');
  let showErrors = false;
  const drawKinds = () => kinds.replaceChildren(chips('Bet type', FOLDS, (v) => v === String(folds), (v) => { folds = v === 'ANY' ? v : Number(v); drawKinds(); }));
  /** Null when it's blank, and false when it isn't an amount. */
  const amount = (box) => (box.value.trim() ? parseMoney(box.value) || false : null);
  function refresh() {
    const [t, s, l, hi, m] = [target, stake, low, high, every].map(amount);
    const isTooMany = t && m && t / m > MOST_MILESTONES;
    const isCrossed = l && hi && l > hi;
    target.setAttribute('aria-invalid', String(t === false || (showErrors && !t)));
    stake.setAttribute('aria-invalid', String(s === false || (showErrors && !s)));
    every.setAttribute('aria-invalid', String(m === false || (showErrors && !!isTooMany)));
    low.setAttribute('aria-invalid', String(l === false));
    high.setAttribute('aria-invalid', String(hi === false || (showErrors && !!isCrossed)));
    takes.textContent = s && l && hi && !isCrossed ? goalTakes(s, l, hi, format()) : 'Fill in your stake and wins to see how often you need to win.';
    const isReady = t && s && l !== false && hi !== false && !isCrossed && m !== false && !isTooMany;
    problem.textContent = !showErrors || isReady ? '' : isTooMany ? `That's more than ${MOST_MILESTONES} milestones. Try a bigger step.` : m === false ? 'Your milestone should be an amount like 25.' : isCrossed ? 'Your smallest win is more than your biggest.' : l === false || hi === false ? 'Your wins should be amounts like 15.' : 'A goal needs a profit and a biggest stake.';
    problem.hidden = !problem.textContent;
    return isReady ? { ...(goal ?? { since: today, isPaused: false, start: null, startOffset: 0, ...(fromNow && startNow(store.bets, today)) }), pence: t, stakePence: s, folds: folds === 'ANY' ? null : folds, lowWinPence: l, highWinPence: hi, milestonePence: m } : null;
  }
  const save = () => {
    showErrors = true;
    const next = refresh();
    if (next && change(() => store.set('goal', moveGoal(goal ?? next, next, store.bets)), 'Goal saved')) swap('goal');
  };
  drawKinds();
  drawStarts();
  refresh();
  return [
    panel(heading('Your goal'), field('Total profit', target, '£'),
      field('A milestone every', every, '£'), small('Milestones are steps on the way. You can leave this empty.'),
      !goal && store.bets.some(isSettled) && starts),
    panel(heading('Your rules'), small(GOAL.sticks), field('Biggest stake', stake, '£'), kinds,
      h('div', { class: 'row' }, field('Smallest win', low, '£'), field('Biggest win', high, '£')), small('A win is your profit, without the stake. You can leave these two empty.')),
    panel(heading('What that takes'), takes, small(GOAL.noPromise)),
    problem, button('Save goal', save, { kind: 'filled' }),
  ];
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
  const formats = h('div');
  const drawFormats = () => formats.replaceChildren(chips('How odds are shown', ODDS_FORMATS, (v) => v === format(), (v) => { change(() => store.set('oddsFormat', v)); drawFormats(); }, { oneRow: true }));
  drawFormats();
  const looks = h('div');
  const drawLooks = () => looks.replaceChildren(chips(LOOK.title, LOOKS, (v) => v === (store.settings.look ?? 'NIGHT'), (v) => { change(() => store.set('look', v)); showLook(); drawLooks(); }, { oneRow: true }));
  drawLooks();
  const has = store.bets.length > 0;
  return [
    panel(heading(LOOK.title), looks, small(LOOK.detail)),
    panel(heading('Monthly limit'), small('The Overview shows how much you have left. Picks are hidden once you reach it. Leave it empty for no limit.'), field('Limit', amount, '£'), kinds),
    panel(heading('Odds'), small('You can type odds in either way.'), formats),
    panel(heading('Your bets'),
      h('p', {}, 'Your bets, goal and settings are saved only on this device. Removing the app or clearing the browser\'s data deletes them, so save a backup now and then.'),
      button('Save a backup', () => saveFile(`betting-tracker-${today}.json`, 'application/json', toBackup(store.bets, store.settings)), { disabled: !has && !store.settings.goal && !limit }),
      button('Restore a backup', restore),
      button('Export to spreadsheet', () => saveFile(`betting-tracker-${today}.csv`, 'text/csv', toCsv(store.bets)), { disabled: !has }),
      small('A backup from the Android app works here too, and the other way round. Slip photos only come back in the Android app.')),
    shareButton(),
    aboutLink(),
  ];
}

// ---- Why use this app? ----

/** The quiet way in: on the Overview until there are results, and at the end of Settings. */
const aboutLink = () => button(ABOUT.link, () => (page ? swap('about') : open('about')), { kind: 'text' });

/** Sends the link to the install page, which has the steps for each kind of phone. */
async function shareApp() {
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Betting Tracker', text: ABOUT.shareText, url: ABOUT.installPage });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return; // They closed the share menu.
    }
  }
  try {
    await navigator.clipboard.writeText(`${ABOUT.shareText}\n${ABOUT.installPage}`);
    toast('Link copied. Paste it into a message.');
  } catch {
    toast(`Send your friend this link: ${ABOUT.installPage}`);
  }
}
const shareButton = () => button(ABOUT.share, shareApp);

function about() {
  return [
    h('p', { class: 'about-headline' }, ABOUT.headline),
    h('p', {}, ABOUT.intro),
    panel(ABOUT.reasons.map(([title, detail]) => h('div', { class: 'reason' }, h('strong', {}, title), h('p', {}, detail)))),
    panel(heading('Good to know'), ABOUT.goodToKnow.map(small), small(ABOUT.help),
      h('a', { class: 'outlined', href: `tel:${ABOUT.helpline.replaceAll(' ', '')}` }, `Call ${ABOUT.helpline}`)),
    shareButton(),
  ];
}

// ---- Odds guide ----

function guide() {
  const g = ODDS_GUIDE;
  const scaleRow = (odds) => {
    const need = guideNeed(odds);
    // The band of green fills as much of the row as the bet has to win.
    return h('div', { class: 'scale-row', style: `--need:${need.rate * 100}%` }, h('b', {}, showOdds(odds, format())), h('span', {}, `has to win ${need.short}`));
  };
  return [
    checker(),
    h('div', { class: 'explanations' }, g.explanations.map(([question, lines]) => h('details', {}, h('summary', {}, question), lines.map((line) => h('p', {}, line))))),
    h('p', {}, g.intro),
    ...g.zones.map(({ title, odds }) => h('section', { class: 'zone' }, heading(title), odds.map((o) => scaleRow(parseOdds(o))))),
  ];
}

/** Says how often a bet has to win at the odds, as they're typed. */
function checker() {
  const g = ODDS_GUIDE;
  const result = h('div', { role: 'status', class: 'stack' });
  const check = () => {
    ui.guideOdds = price.value;
    const odds = parseOdds(price.value);
    const isWrong = price.value.trim() !== '' && !odds;
    price.setAttribute('aria-invalid', String(isWrong));
    if (!odds) return result.replaceChildren(h('p', {}, isWrong ? g.problem : g.hint));
    const need = guideNeed(odds);
    // Ten bets, with as many filled in as have to win.
    const dots = h('div', { class: 'dots', 'aria-hidden': 'true' }, Array.from({ length: 10 }, (_, i) => h('i', { style: `--filled:${Math.min(1, Math.max(0, need.rate * 10 - i)) * 100}%` })));
    return result.replaceChildren(h('div', { class: 'need' }, h('div', { class: 'big' }, `${showOdds(odds, format())} has to win ${need.long}`), dots, h('p', {}, g.means)), small(g.notPrediction));
  };
  const price = h('input', { type: 'text', value: ui.guideOdds, inputmode: oddsKeyboard(format()), autocomplete: 'off', oninput: check });
  check();
  return panel(heading(g.check), field(g.odds, price), result);
}

// ---- Leading a new person to their first bet ----

/** 'on' when it was asked for, 'off' once it's skipped or a bet is added, and unset for someone new. */
const isGuided = () => !store.bets.length && store.settings.guide !== 'off'
  // Bets added in the browser don't follow someone to the home screen on an iPhone, so those steps come first.
  && (store.settings.guide === 'on' || !(isApple && installCard()));

function setGuiding(on) {
  if (change(() => store.set('guide', on ? 'on' : 'off'))) draw();
}

function drawGuide() {
  if (store.bets.length && store.settings.guide !== 'off') store.set('guide', 'off');
  const key = !page && isGuided() && { overview: 'tab:bets', bets: 'Start from a photo' }[ui.tab];
  if (!key) return pointAt(null);
  const skip = button(FIRST_SLIP.skip, () => setGuiding(false), { kind: 'text' });
  const target = app.querySelector(`[data-key="${key}"]`);
  if (ui.tab === 'overview') return pointAt(target, FIRST_SLIP.openBets, skip);
  return pointAt(target, FIRST_SLIP.pickPhoto, button(FIRST_SLIP.type, () => openForm(newDraft(today)), { kind: 'text' }), skip);
}

// ---- Drawing the page ----

const TABS = { overview: ['Overview', 'chart', overview], bets: ['Bets', 'list', betsTab], report: ['Report', 'report', reportTab], guide: ['Guide', 'guide', guide] };

const TITLES = { settings: 'Settings', about: ABOUT.link, goal: GOAL.title, 'goal-rules': 'Goal and rules' };

function showTab(tab) {
  Object.assign(ui, { tab, selected: null, ahead: null, outcome: null });
  draw();
  scrollTo(0, 0);
}

const iconButton = (name, label, onclick) => h('button', { type: 'button', class: 'icon', 'aria-label': label, 'data-key': label, onclick }, icon(name));

function draw() {
  drawPage();
  drawGuide();
  checkGoal();
}

/** Made once, because redrawing it would stop the ball or the slip halfway. */
let header;
/** Pages for typing amounts show them, because nobody can fill in what they can't see. */
const COVERED_PAGES = ['goal'];

function drawPage() {
  today = todayHere();
  header ??= makeHeader({ onHide: (on) => { if (change(() => store.set('hideMoney', on))) draw(); }, onMenu: () => open('settings') });
  const isHidden = store.settings.hideMoney === true;
  coverMoney(isHidden && (page ? COVERED_PAGES.includes(page) || Boolean(page.view) : ui.tab !== 'guide'));
  if (page) header.placed(false);
  if (page) {
    const { draft, note, wasLookedAt } = page;
    const part = page.view && reportPage(page.view);
    const main = h('main', { class: 'stack' });
    const remove = async () => {
      if (await confirm('Delete this bet?', 'It will be removed from your history and charts.', 'Delete') && change(() => store.remove(draft.id), 'Bet deleted')) close();
    };
    app.replaceChildren(
      h('div', { class: 'bar' }, iconButton('back', 'Back', () => history.back()), h('h1', {}, part?.title ?? TITLES[page] ?? (draft?.id ? 'Edit bet' : 'Add bet')),
        draft?.id ? iconButton('delete', 'Delete bet', remove) : ''), main);
    if (page === 'settings') main.append(...settings());
    else if (page === 'about') main.append(...about());
    else if (page === 'goal') add(main, goalPage());
    else if (page === 'goal-rules') add(main, goalRules());
    else if (part) add(main, part.body);
    else if (page.reading) main.append(panel(h('div', { role: 'status' }, heading('Reading the slip…')), h('progress', { 'aria-label': 'Reading the slip' }), small('The first time takes longer, because it downloads the slip reader (about 5 MB). Your photo stays on this device.')));
    else {
      // The form replaces everything in its own box.
      const form = h('div', { class: 'stack' });
      add(main, [isGuided() && stepNote(FIRST_SLIP.save), form]);
      drawForm(form, { draft, note, caution: wasLookedAt && FIRST_SLIP.misread, format: format(), bets: store.bets, today, goal: store.settings.goal, onSave: (bet) => { if (change(() => store.save(bet), 'Bet saved')) close(); } });
    }
    return;
  }
  const [title, , body] = TABS[ui.tab];
  header.update({ views: ui.tab === 'overview' ? titleViews(title, store.bets, today) : [{ label: '', value: ui.tab === 'guide' ? ODDS_GUIDE.title : title }], lines: monthSlip(store.bets, store.settings.limit, today), isHidden });
  const focused = document.activeElement?.dataset?.key;
  const scrolls = [...app.querySelectorAll('[data-scroll]')].map((e) => [e.dataset.scroll, e.scrollLeft]);
  app.replaceChildren(
    header.element,
    h('main', { class: 'stack' }, body()),
    h('nav', {}, Object.entries(TABS).map(([tab, [label, name]]) =>
      h('button', { type: 'button', 'data-key': `tab:${tab}`, 'aria-current': tab === ui.tab ? 'page' : null, onclick: () => showTab(tab) }, h('span', {}, icon(name)), label))));
  header.placed(true);
  for (const [name, left] of scrolls) {
    const element = app.querySelector(`[data-scroll="${name}"]`);
    if (element) element.scrollLeft = left;
  }
  if (focused) app.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}

/** Leaves a form and the guide alone, because redrawing them would lose the person's place. */
const refresh = () => { if (!page && ui.tab !== 'guide') draw(); };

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
      saved = localStorage.getItem('dev-bets.all');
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
  addEventListener('storage', () => { store.load(); showLook(); refresh(); });
  let width = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; refresh(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (todayHere() !== today) refresh(); fetchPicks(); } });
}

start();
