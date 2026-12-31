// The sums and wording of the Android app (app/src/main/java/com/nmeaden/bettracker/domain), kept the same on purpose.
// Money is whole pence, dates are 'YYYY-MM-DD' text, and an exact price is {num, den}: profit per stake as a fraction.

export const RESULTS = { PENDING: 'Pending', WON: 'Won', LOST: 'Lost', VOID: 'Void' };
export const STATUSES = { PENDING: 'Pending', WON: 'Won', LOST: 'Lost', VOID: 'Void', CASHED_OUT: 'Cashed out' };

const sum = (list, of) => list.reduce((total, item) => total + of(item), 0);
const average = (list) => sum(list, (x) => x) / list.length;
const groupBy = (list, key) => {
  const groups = new Map();
  for (const item of list) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return groups;
};

// ---- Dates ----

const DAY_MS = 86_400_000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const dayNumber = (date) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
const fromDayNumber = (day) => new Date(day * DAY_MS).toISOString().slice(0, 10);
export const addDays = (date, days) => fromDayNumber(dayNumber(date) + days);
const weekday = (date) => new Date(dayNumber(date) * DAY_MS).getUTCDay();
const dayOfMonth = (date) => Number(date.slice(8));
export const monthName = (date) => MONTHS[Number(date.slice(5, 7)) - 1];
const shortMonth = (date) => monthName(date).slice(0, 3);
const lengthOfMonth = (date) => new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate();

/** The date on this device's clock. */
export function todayHere(now = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function isDate(text) {
  return typeof text === 'string' && /^\d{4}-\d\d-\d\d$/.test(text) && !Number.isNaN(dayNumber(text)) && fromDayNumber(dayNumber(text)) === text;
}

export function formatDate(date, today) {
  if (date === today) return 'Today';
  if (date === addDays(today, -1)) return 'Yesterday';
  if (date === addDays(today, 1)) return 'Tomorrow';
  const year = date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${date.slice(0, 4)}`;
  return `${WEEKDAYS[weekday(date)]} ${dayOfMonth(date)} ${shortMonth(date)}${year}`;
}

export const dayAndMonth = (date) => `${dayOfMonth(date)} ${monthName(date)}`;
export const monthAndYear = (date) => `${shortMonth(date)} ${date.slice(0, 4)}`;
export const axisDate = (date, withYear) => `${dayOfMonth(date)} ${shortMonth(date)}${withYear ? ` ${date.slice(2, 4)}` : ''}`;

// ---- Odds and money ----

/** Reads decimal odds like 1.91, and fractions like 10/11. Null when it's neither. */
export function parseOdds(text) {
  const typed = text.trim();
  if (typed.toLowerCase() === 'evens') return { num: 1, den: 1 };
  const fraction = /^(\d{1,5})\s*\/\s*(\d{1,4})$/.exec(typed);
  if (fraction) {
    const [num, den] = [Number(fraction[1]), Number(fraction[2])];
    return num > 0 && den > 0 ? { num, den } : null;
  }
  const decimal = /^(\d{1,6})(?:\.(\d*))?$/.exec(typed) ?? /^()\.(\d+)$/.exec(typed);
  if (!decimal) return null;
  const places = (decimal[2] ?? '').replace(/0+$/, '');
  if (places.length > 3) return null;
  const thousandths = Number(decimal[1]) * 1000 + Number(places.padEnd(3, '0')) - 1000;
  if (thousandths <= 0 || thousandths > 100_000_000) return null;
  return places.length > 2 ? { num: thousandths, den: 1000 } : { num: thousandths / 10, den: 100 };
}

export const decimalOf = (odds) => 1 + odds.num / odds.den;

/** Whole-number division, rounding halves up. */
const divide = (top, bottom) => Number((2n * top + bottom) / (2n * bottom));
const multiplied = (odds) => odds.reduce(([top, bottom], o) => [top * BigInt(o.num + o.den), bottom * BigInt(o.den)], [1n, 1n]);

/** What a stake returns if every price wins, to the nearest penny. */
export function returnPence(stakePence, odds) {
  const [top, bottom] = multiplied(odds);
  return divide(top * BigInt(stakePence), bottom);
}

/** Several prices multiplied together, as decimal odds to two places. */
export function combinedOdds(odds) {
  const [top, bottom] = multiplied(odds);
  return (divide(top * 100n, bottom) / 100).toFixed(2);
}

/** Only bet365 uses a third place, as in 1.575. */
export const oddsText = (odds) => (odds.den === 1000 && odds.num % 10 !== 0 ? ((odds.num + 1000) / 1000).toFixed(3) : combinedOdds([odds]));

/** Text that parseOdds turns back into the same price, so editing a bet never shifts it. */
export function exactOdds(odds) {
  const back = parseOdds(oddsText(odds));
  return back && back.num * odds.den === odds.num * back.den ? oddsText(odds) : `${odds.num}/${odds.den}`;
}

export const plainMoney = (pence) => `${pence < 0 ? '-' : ''}${Math.floor(Math.abs(pence) / 100)}.${String(Math.abs(pence) % 100).padStart(2, '0')}`;

export function formatMoney(pence, signed = false) {
  const sign = pence < 0 ? '-' : signed && pence > 0 ? '+' : '';
  const [pounds, pennies] = plainMoney(Math.abs(pence)).split('.');
  return `${sign}£${pounds.replace(/\B(?=(\d{3})+$)/g, ',')}.${pennies}`;
}

export function parseMoney(text) {
  const typed = /^(\d+)(?:\.(\d*))?$/.exec(text.trim().replace(/^£/, '').replaceAll(',', '').trim());
  if (!typed) return null;
  const pennies = (typed[2] ?? '').replace(/0+$/, '');
  if (pennies.length > 2) return null;
  const pence = Number(typed[1]) * 100 + Number(pennies.padEnd(2, '0'));
  return pence <= 100_000_000 ? pence : null;
}

// ---- One bet ----

export function statusOf(bet) {
  if (bet.cashOutPence != null) return 'CASHED_OUT';
  if (bet.legs.some((l) => l.result === 'LOST')) return 'LOST';
  if (bet.legs.some((l) => l.result === 'PENDING')) return 'PENDING';
  return bet.legs.every((l) => l.result === 'VOID') ? 'VOID' : 'WON';
}

export const isSettled = (bet) => statusOf(bet) !== 'PENDING';
/** Won or lost on its legs. Void and cashed-out bets say nothing about the strike rate. */
export const isDecided = (bet) => ['WON', 'LOST'].includes(statusOf(bet));
const isWon = (bet) => statusOf(bet) === 'WON';

/** Prices still in play. A void leg drops out, and with it any boost on the full treble. */
function liveOdds(bet) {
  // Without prices for the legs, nobody but the bookmaker can say what a void one takes off.
  if (bet.boostedOdds && bet.legs.some((l) => !l.odds)) return [bet.boostedOdds];
  const running = bet.legs.filter((l) => l.result !== 'VOID');
  return bet.boostedOdds && running.length === bet.legs.length ? [bet.boostedOdds] : running.map((l) => l.odds).filter(Boolean);
}

export const potentialReturn = (bet) => returnPence(bet.stakePence, liveOdds(bet));
export const betOddsText = (bet) => (bet.boostedOdds ? oddsText(bet.boostedOdds) : combinedOdds(bet.legs.map((l) => l.odds).filter(Boolean)));
/** The price taken, including the stake, before any leg was voided. */
export const betDecimal = (bet) =>
  bet.boostedOdds ? decimalOf(bet.boostedOdds) : bet.legs.reduce((total, l) => total * (l.odds ? decimalOf(l.odds) : 1), 1);

export function returned(bet) {
  switch (statusOf(bet)) {
    case 'VOID': return bet.stakePence;
    case 'WON': return potentialReturn(bet);
    case 'CASHED_OUT': return bet.cashOutPence;
    default: return 0;
  }
}

/** Zero while pending, so open bets never count as losses. */
export const profit = (bet) => (isSettled(bet) ? returned(bet) - bet.stakePence : 0);

export function moneyLine(bet) {
  const stake = `${formatMoney(bet.stakePence)} at ${betOddsText(bet)}`;
  return isSettled(bet) ? `${stake}, returned ${formatMoney(returned(bet))}` : `${stake}, returns ${formatMoney(potentialReturn(bet))} if it wins`;
}

// ---- Totals and charts ----

export function summarise(bets) {
  const settled = bets.filter(isSettled);
  const won = settled.filter(isWon).length;
  const lost = settled.filter((b) => statusOf(b) === 'LOST').length;
  const staked = sum(settled, (b) => b.stakePence);
  /** Everything paid back, stakes included: wins, cash outs and refunded void bets. */
  const returnedPence = sum(settled, returned);
  const profitPence = returnedPence - staked;
  return {
    settled: settled.length, pending: bets.length - settled.length, won, lost, stakedPence: staked, returnedPence, profitPence,
    strikeRate: won + lost === 0 ? null : won / (won + lost),
    returnOnStake: staked === 0 ? null : profitPence / staked,
  };
}

/** The strike rate that would exactly break even at the prices taken. */
export function breakEvenRate(bets) {
  const decided = bets.filter(isDecided);
  return decided.length ? sum(decided, (b) => b.stakePence) / sum(decided, (b) => b.stakePence * betDecimal(b)) : null;
}

const byDay = (bets) => [...groupBy(bets.filter(isSettled), (b) => b.date)].sort(([a], [b]) => (a < b ? -1 : 1));

/** Running profit in pounds after each day that had a settled bet. */
export function runningProfit(bets) {
  let total = 0;
  return byDay(bets).map(([date, day]) => {
    total += sum(day, profit);
    return { date, value: total / 100, bets: day };
  });
}

/** Strike rate, 0 to 100, over the last `window` won or lost bets, or all of them when null. Skips days before the window fills. */
export function strikeRateTrend(bets, window) {
  const results = [];
  return byDay(bets.filter(isDecided)).flatMap(([date, day]) => {
    results.push(...day.map(isWon));
    if (window != null && results.length < window) return [];
    const recent = window == null ? results : results.slice(-window);
    return [{ date, value: (100 * recent.filter(Boolean).length) / recent.length, bets: day }];
  });
}

export function periodStart(period, date) {
  if (period === 'WEEK') return addDays(date, -((weekday(date) + 6) % 7));
  return period === 'MONTH' ? `${date.slice(0, 8)}01` : date;
}

export function profitByPeriod(bets, period) {
  return [...groupBy(bets.filter(isSettled), (b) => periodStart(period, b.date))]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, group]) => ({ date, value: sum(group, profit) / 100, bets: group }));
}

const legDecided = (leg) => leg.result === 'WON' || leg.result === 'LOST';
const legsWon = (legs) => legs.filter((l) => l.result === 'WON').length;

/** How often legs win, grouped by `key`. Pending and void legs are left out. */
export function legStrikeRates(legs, key) {
  return [...groupBy(legs.filter(legDecided), (l) => key(l).trim() ? key(l) : 'Not set')]
    .map(([name, group]) => ({ name, won: legsWon(group), total: group.length, rate: legsWon(group) / group.length }))
    .sort((a, b) => b.total - a.total || (a.name < b.name ? -1 : 1));
}

/** Round axis values that cover min to max, always including zero. */
export function niceTicks(min, max, target = 4) {
  const low = Math.min(min, 0);
  const high = Math.max(max, 0);
  if (low === high) return [0, 1];
  const raw = (high - low) / target;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].find((s) => s * magnitude >= raw * 0.999) * magnitude;
  const ticks = [];
  for (let i = Math.floor(low / step + 1e-9); i <= Math.ceil(high / step - 1e-9); i++) ticks.push(i * step);
  return ticks;
}

// ---- Projection ----

export const PROJECTION_WINDOW = 30;
export const PROJECTION_MINIMUM = 5;
/**
 * How many bets' worth of say the odds get beside the recent results. Few people beat the odds by much and thirty bets are
 * mostly luck, so a lucky run mustn't promise a profit and an unlucky one mustn't promise a loss.
 */
const ODDS_WEIGHT = 100;
/** A bookmaker's price is about 5% short of fair on each leg. This is a usual figure, not one read from any slip. */
const FAIR_SHARE = 0.95;
const RUN_STRETCH = 30;

const inOrder = (bets) => [...bets].sort((a, b) => (a.date === b.date ? a.id - b.id : a.date < b.date ? -1 : 1));

/** How often bets at these odds would win for someone with no edge, once the bookmaker's cut is allowed for. */
const oddsRate = (bets) => sum(bets, (b) => b.stakePence * FAIR_SHARE ** b.legs.length) / sum(bets, (b) => b.stakePence * betDecimal(b));

function logGamma(x) {
  let shift = 0;
  while (x < 10) shift -= Math.log(x++);
  return shift + (x - 0.5) * Math.log(x) - x + 0.918938533204673 + 1 / (12 * x) - 1 / (360 * x ** 3);
}

/** The chance of each number of wins from `count` bets. The true strike rate is itself uncertain, as `a` wins to `b` losses. */
function winChances(count, a, b) {
  const beta = (x, y) => logGamma(x) + logGamma(y) - logGamma(x + y);
  return Array.from({ length: count + 1 }, (_, k) =>
    Math.exp(logGamma(count + 1) - logGamma(k + 1) - logGamma(count - k + 1) + beta(k + a, count - k + b) - beta(a, b)));
}

/** The number of wins with `share` of the chances below it, read between whole wins so that a range widens smoothly. */
function winsAt(chances, share) {
  let below = 0;
  for (let k = 0; k < chances.length; k++) {
    if (below + chances[k] >= share) return Math.min(chances.length - 1, Math.max(0, k - 0.5 + (share - below) / chances[k]));
    below += chances[k];
  }
  return chances.length - 1;
}

/** Rolls the last 30 won or lost bets forward at the recent pace. Null until there are 5 of them. */
export function project(bets, today) {
  const recent = inOrder(bets.filter((b) => isDecided(b) && b.date <= today)).slice(-PROJECTION_WINDOW);
  if (recent.length < PROJECTION_MINIMUM) return null;
  const n = recent.length;
  const won = recent.filter(isWon).length;
  const stake = average(recent.map((b) => b.stakePence));
  const payout = average(recent.map((b) => b.stakePence * betDecimal(b)));
  const fair = oddsRate(recent);
  const a = won + fair * ODDS_WEIGHT;
  const b = n - won + (1 - fair) * ODDS_WEIGHT;

  const placed = bets.filter((x) => x.date <= today && x.date > addDays(today, -30));
  const firstDay = placed.map((x) => x.date).sort()[0];
  const perDay = firstDay ? placed.length / (dayNumber(today) - dayNumber(firstDay) + 1) : 0;
  const open = bets.filter((x) => !isSettled(x)).length;

  /** What `days` more days add to the profit made so far. Open bets are counted, because they will settle too. */
  const estimate = (days) => {
    const count = days === 0 ? 0 : Math.round(days * perDay) + open;
    const chances = winChances(count, a, b);
    const change = (wins) => Math.round(wins * payout - count * stake);
    const at = (share) => change(winsAt(chances, share));
    return {
      bets: count, stakedPence: Math.round(count * stake), expectedPence: change((count * a) / (a + b)),
      lowPence: at(0.1), innerLowPence: at(0.25), innerHighPence: at(0.75), highPence: at(0.9),
      outcomes: chances.map((chance, wins) => ({ wins, chance, profitPence: change(wins) })),
      chanceUp: sum(chances.map((chance, wins) => (change(wins) > 0 ? chance : 0)), (x) => x),
    };
  };

  // Today counts as still to come only if nothing has been placed yet.
  const daysLeft = lengthOfMonth(today) - dayOfMonth(today) + (bets.some((x) => x.date === today) ? 0 : 1);
  const month = estimate(daysLeft);
  const soFar = sum(bets.filter((x) => x.date.slice(0, 7) === today.slice(0, 7)), profit);
  return {
    basedOn: n, won, strikeRate: won / n, isEarly: n < PROJECTION_WINDOW, oddsRate: fair, rate: a / (a + b), perDay,
    stakePence: Math.round(stake), daysLeft, estimate,
    next30Days: estimate(30),
    thisMonth: { ...month, expectedPence: soFar + month.expectedPence, lowPence: soFar + month.lowPence, highPence: soFar + month.highPence },
  };
}

/** The chance that `count` bets in a row hold a losing run of `run` or longer somewhere. */
export function losingRunChance(run, count, rate) {
  // ending[i] is the chance of being on a run of i losses without having reached `run` yet.
  let ending = [1, ...Array(run - 1).fill(0)];
  for (let i = 0; i < count; i++) ending = [sum(ending, (x) => x) * rate, ...ending.slice(0, -1).map((x) => x * (1 - rate))];
  return 1 - sum(ending, (x) => x);
}

/** How normal losing runs are at the odds taken, whatever the results have been. Null until there are 5 won or lost bets. */
export function losingRuns(bets, today) {
  const decided = inOrder(bets.filter((b) => isDecided(b) && b.date <= today));
  if (decided.length < PROJECTION_MINIMUM) return null;
  const recent = decided.slice(-PROJECTION_WINDOW);
  const rate = oddsRate(recent);
  const lastWin = decided.findLastIndex(isWon);
  const run = decided.slice(lastWin + 1);
  const chance = (length) => losingRunChance(length, RUN_STRETCH, rate);
  const lengths = Array.from({ length: RUN_STRETCH }, (_, i) => i + 1);
  const nearest = (share) => lengths.reduce((best, x) => (Math.abs(chance(x) - share) < Math.abs(chance(best) - share) ? x : best));
  const shown = new Set([0.9, 0.7, 0.5, 0.3, 0.1].map(nearest));
  if (run.length >= 2) shown.add(run.length);
  // The longest run that is more likely than not.
  const usual = Math.max(1, lengths.filter((x) => chance(x) >= 0.5).length);
  const before = decided.slice(0, lastWin + 1).slice(-PROJECTION_WINDOW);
  return {
    results: decided.slice(-RUN_STRETCH).map((b) => ({ date: b.date, won: isWon(b) })), current: run.length, chance: chance(Math.max(1, run.length)), usual,
    usualCostPence: Math.round(usual * average(recent.map((b) => b.stakePence))),
    rows: [...shown].sort((x, y) => x - y).map((length) => ({ length, chance: chance(length), isCurrent: length === run.length && run.length >= 2 })),
    stakeInRunPence: run.length ? Math.round(average(run.map((b) => b.stakePence))) : null,
    stakeBeforePence: before.length ? Math.round(average(before.map((b) => b.stakePence))) : null,
  };
}

/** What a losing run does and doesn't say. It never hints that a win is due, because one isn't. */
export function runLines(r) {
  if (r.current < 2) return [`At your odds, the longest losing run in ${RUN_STRETCH} bets is usually ${r.usual} or more. At your usual stake, a run of ${r.usual} costs ${formatMoney(r.usualCostPence)}.`];
  const often = `At your odds, a losing run of ${r.current} or more turns up in ${inTen(r.chance)} stretches of ${RUN_STRETCH} bets.`;
  const reading = r.chance >= 0.5 ? "That's a normal part of betting at these prices, so on its own it doesn't mean your picks have got worse."
    : r.chance >= 0.1 ? "It's a longer run than usual, but luck alone still does this."
      : "Luck alone rarely does this, so it's worth looking at which bets are losing.";
  const [now, before] = [r.stakeInRunPence, r.stakeBeforePence];
  const stakes = before == null ? null
    : now > before * 1.05 ? `Your stakes have averaged ${formatMoney(now)} in this run, up from ${formatMoney(before)} before it. Bigger stakes make a run cost more.`
      : "You haven't raised your stakes to chase it, which keeps the cost of a run down.";
  return [`${often} ${reading}`, stakes, "The next bet isn't more likely to win because the last ones lost."].filter(Boolean);
}

/** A chance in words, such as "about 7 in 10". */
export function inTen(chance) {
  const tenths = Math.round(chance * 10);
  return chance < 0.05 ? 'fewer than 1 in 20' : tenths >= 10 ? 'nearly all' : `about ${Math.max(1, tenths)} in 10`;
}

// ---- Filters ----

export const PRESETS = {
  ALL: 'All time', LAST_7: 'Last 7 days', LAST_30: 'Last 30 days', LAST_90: 'Last 90 days', THIS_MONTH: 'This month', CUSTOM: 'Custom dates',
};
export const ODDS_BANDS = { UNDER_4: 'Under 4.00', TARGET: '4.00 to 5.00', OVER_5: 'Over 5.00' };

/** An empty list means "any". */
export const NO_FILTER = Object.freeze({ preset: 'ALL', from: null, to: null, statuses: [], sports: [], markets: [], bookmakers: [], oddsBands: [] });

export const activeFilters = (f) =>
  (f.preset === 'ALL' ? 0 : 1) + [f.statuses, f.sports, f.markets, f.bookmakers, f.oddsBands].filter((list) => list.length).length;

function filterRange(f, today) {
  switch (f.preset) {
    case 'LAST_7': return [addDays(today, -6), today];
    case 'LAST_30': return [addDays(today, -29), today];
    case 'LAST_90': return [addDays(today, -89), today];
    case 'THIS_MONTH': return [periodStart('MONTH', today), `${today.slice(0, 8)}${lengthOfMonth(today)}`];
    case 'CUSTOM': return [f.from, f.to];
    default: return [null, null];
  }
}

export function oddsBand(bet) {
  const price = betDecimal(bet) + 1e-10;
  return price < 4 ? 'UNDER_4' : price < 5 + 1e-9 ? 'TARGET' : 'OVER_5';
}

const allows = (list, value) => list.length === 0 || list.includes(value);
/** Sport and market must match on the same leg. */
export const matchesLeg = (f, leg) => allows(f.sports, leg.sport) && allows(f.markets, leg.market);

export function applyFilter(f, bets, today) {
  const [from, to] = filterRange(f, today);
  return bets.filter((bet) =>
    (!from || bet.date >= from) && (!to || bet.date <= to) && allows(f.statuses, statusOf(bet)) &&
    allows(f.bookmakers, bet.bookmaker) && allows(f.oddsBands, oddsBand(bet)) && bet.legs.some((l) => matchesLeg(f, l)));
}

// ---- Monthly limit ----

/** `limit` is {pence, kind}, where kind is STAKED or LOST. Open bets count towards what's staked, but not what's lost. */
export function limitUsed(limit, bets, today) {
  const month = bets.filter((b) => b.date.slice(0, 7) === today.slice(0, 7));
  return limit.kind === 'STAKED' ? sum(month, (b) => b.stakePence) : Math.max(0, -sum(month, profit));
}

// ---- The daily pick ----

export function readPicks(file) {
  const text = (v) => typeof v === 'string';
  const goodLeg = (l) => l && [l.sport, l.event, l.selection, l.odds].every(text);
  if (!Array.isArray(file?.picks)) return [];
  return file.picks
    .filter((p) => p && text(p.date) && (p.legs === undefined || (Array.isArray(p.legs) && p.legs.every(goodLeg))))
    .map((p) => ({ date: p.date, note: p.note ?? '', legs: (p.legs ?? []).map((l) => ({ market: '', start: '', why: '', chance: null, ...l })) }));
}

export const nextPick = (picks, today) => picks.filter((p) => isDate(p.date) && p.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1))[0] ?? null;
/** Changes when the date or any selection does, so a changed pick counts as a new one. */
export const pickKey = (pick) => pick.date + pick.legs.map((l) => `|${l.selection}`).join('');

export function pickOdds(pick) {
  const odds = pick.legs.map((l) => parseOdds(l.odds));
  return odds.length && odds.every(Boolean) ? odds : null;
}

export function pickOneIn(pick) {
  if (!pick.legs.length || pick.legs.some((l) => !l.chance)) return null;
  return `1 in ${Math.round(1 / pick.legs.reduce((all, l) => (all * l.chance) / 100, 1))}`;
}

/** True when a bet from the last few days has all these selections. Slips spell teams differently, so part of a name will do. */
export function isPickLogged(pick, bets) {
  const same = (a, b) => {
    const [x, y] = [a.trim().toLowerCase(), b.trim().toLowerCase()];
    return x !== '' && y !== '' && (x.includes(y) || y.includes(x));
  };
  return pick.legs.length > 0 && bets.some((bet) =>
    bet.date >= addDays(pick.date, -3) && bet.date <= pick.date && pick.legs.every((leg) => bet.legs.some((l) => same(l.selection, leg.selection))));
}

// ---- Report ----

export const percent = (rate) => (rate == null ? '–' : `${Math.round(rate * 100)}%`);
/** For chances, so that something merely likely never reads as certain. */
export const chanceText = (chance) => (chance > 0.99 ? 'over 99%' : chance < 0.01 ? 'under 1%' : percent(chance));
export const plural = (n, word) => (n === 1 ? `1 ${word}` : `${n} ${word}s`);

const FORM = 10;
const ENOUGH_LEGS = 10;

/** Explains the results in words. `bets` may already be filtered. `id` says which part of the Report a section belongs to. */
export function writeReport(bets) {
  const summary = summarise(bets);
  if (summary.settled === 0) return [];
  const decided = bets.filter(isDecided).sort((a, b) => (a.date === b.date ? a.id - b.id : a.date < b.date ? -1 : 1));
  if (decided.length < PROJECTION_MINIMUM) return [headline(summary), tooEarly(decided)];
  return [
    headline(summary), strikeRate(decided), form(decided), losses(decided),
    legReport('Sports', decided, (l) => l.sport), legReport('Markets', decided, (l) => l.market),
    trust(decided),
  ].filter(Boolean);
}

function headline(s) {
  const p = s.profitPence;
  const outcome = p > 0 ? `You're up ${formatMoney(p)}` : p < 0 ? `You're down ${formatMoney(-p)}` : "You're exactly level";
  const pence = Math.round(Math.abs(s.returnOnStake ?? 0) * 100);
  const perPound = p === 0 ? '' : ` That's a ${p > 0 ? 'gain' : 'loss'} of ${pence}p for every £1 staked.`;
  return { id: 'stand', title: 'Where you stand', text: `${outcome} after ${plural(s.settled, 'settled bet')}, with ${formatMoney(s.stakedPence)} staked.${perPound}` };
}

function tooEarly(decided) {
  const needed = breakEvenRate(decided);
  const target = needed == null ? '' : ` At the odds you've taken so far, you need to win ${percent(needed)} of your bets to break even.`;
  return {
    id: 'early', title: 'Too early to say more',
    text: `The full report starts at ${PROJECTION_MINIMUM} won or lost bets, and you have ${decided.length || 'none'}.${target}`,
  };
}

function strikeRate(decided) {
  const needed = breakEvenRate(decided);
  const won = decided.filter(isWon).length;
  const rate = won / decided.length;
  const target = Math.ceil(needed * decided.length - 1e-9);
  const verdict = rate > needed ? "That is above the line, which is why you're winning on these bets."
    : rate < needed ? `That is below the line. You needed ${plural(target, 'win')} from these bets and got ${won}.`
      : 'That is right on the line.';
  return {
    id: 'strike', title: 'Strike rate',
    text: `You've won ${won} of ${decided.length}, or ${percent(rate)}. At your average odds of about ${(1 / needed).toFixed(2)} you need ${percent(needed)} to break even. ${verdict}`,
  };
}

function form(decided) {
  if (decided.length < FORM) return null;
  const recent = decided.slice(-FORM);
  const recentWon = recent.filter(isWon).length;
  const earlier = decided.slice(0, -FORM);
  let compare = '';
  if (earlier.length >= FORM) {
    const before = earlier.filter(isWon).length / earlier.length;
    const change = recentWon / FORM - before;
    const reading = Math.abs(change) < 0.1 ? 'much the same as' : change > 0 ? 'better than' : 'worse than';
    compare = ` That is ${reading} the ${percent(before)} you won before that.`;
  }
  const last = statusOf(decided.at(-1));
  let streak = 0;
  while (streak < decided.length && statusOf(decided.at(-1 - streak)) === last) streak++;
  const run = streak < 2 ? '' : ` You're on a run of ${streak} ${last === 'WON' ? 'wins' : 'losses'}.`;
  return { id: 'form', title: 'Recent form', text: `Your last ${FORM} bets had ${plural(recentWon, 'win')} and came to ${formatMoney(sum(recent, profit), true)}.${compare}${run}` };
}

function losses(decided) {
  // Only bets with every leg settled can say how many legs let them down.
  const lost = decided.filter((b) => statusOf(b) === 'LOST' && b.legs.every((l) => l.result !== 'PENDING'));
  if (!lost.length) return null;
  const byOne = lost.filter((b) => b.legs.filter((l) => l.result === 'LOST').length === 1).length;
  const reading = lost.length < 5 ? ''
    : byOne * 2 >= lost.length ? ' One leg going down is the usual way for a treble to lose, so this is normal, not bad luck.'
      : " Most of them had two or more losing legs, so they weren't close.";
  return { id: 'losses', title: 'How your bets lose', text: `${byOne} of ${plural(lost.length, 'losing bet')} went down by a single leg.${reading}` };
}

function legReport(title, decided, key) {
  // Legs without a price of their own have nothing to be compared with.
  const settled = decided.flatMap((b) => b.legs).filter((l) => l.odds && legDecided(l));
  if (!settled.length) return null;
  // Compared with what the prices implied, because a leg at 1.50 should win more often than one at 3.00.
  const groups = [...groupBy(settled, (l) => key(l).trim() ? key(l) : 'Not set')]
    .map(([name, legs]) => ({ name, won: legsWon(legs), total: legs.length, expected: sum(legs, (l) => 1 / decimalOf(l.odds)) }))
    .filter((g) => g.total >= ENOUGH_LEGS)
    .sort((a, b) => (b.won - b.expected) / b.total - (a.won - a.expected) / a.total);
  const describe = (g) => `${g.name}: ${g.won} of ${g.total} legs won, where the odds implied about ${Math.round(g.expected)}`;
  const id = title.toLowerCase();
  const what = title.toLowerCase().slice(0, -1);
  if (!groups.length) return { id, title, text: `No ${what} has ${ENOUGH_LEGS} settled legs yet, so it's too soon to compare them.` };
  if (groups.length === 1) return { id, title, text: `${describe(groups[0])}. It's the only ${what} with enough legs to judge.` };
  return { id, title, best: groups[0].name, text: `Doing best against its odds is ${describe(groups[0])}. Doing worst is ${describe(groups.at(-1))}.` };
}

function trust(decided) {
  const needed = breakEvenRate(decided);
  const n = decided.length;
  const won = decided.filter(isWon).length;
  const above = won > needed * n;
  // The chance of a result at least this good (or bad) if the true strike rate only just broke even.
  let chance = 0;
  for (let k = above ? won : 0; k <= (above ? n : won); k++) chance += binomial(n, k, needed);
  const shown = chance < 0.01 ? 'less than 1%' : `about ${percent(Math.min(chance, 1))}`;
  const side = above ? 'at least this many wins' : 'this few wins or fewer';
  const verdict = chance > 0.05 ? "That's common enough that these results could just be luck."
    : "That's unlikely to be luck alone, though it doesn't promise the same from here.";
  return { id: 'luck', couldBeLuck: chance > 0.05, title: 'How sure is this?', text: `Someone who only breaks even in the long run would still get ${side} from ${n} bets ${shown} of the time. ${verdict}` };
}

function binomial(n, k, p) {
  let log = 0;
  for (let i = 1; i <= k; i++) log += Math.log((n - k + i) / i);
  return Math.exp(log + k * Math.log(p) + (n - k) * Math.log(1 - p));
}

/** The latest week to have reached its Sunday. Null when it had no bets. */
export function weekReport(bets, today) {
  const sunday = addDays(today, -weekday(today));
  const weekTo = (end) => bets.filter((b) => b.date >= addDays(end, -6) && b.date <= end);
  const week = weekTo(sunday);
  if (!week.length) return null;
  const settled = week.filter(isSettled);
  const before = weekTo(addDays(sunday, -7)).filter(isSettled);
  const made = sum(settled, profit);
  const lines = [];
  if (settled.length) {
    const outcome = made > 0 ? `finished ${formatMoney(made)} up` : made < 0 ? `finished ${formatMoney(-made)} down` : 'finished level';
    lines.push(`You ${outcome}, winning ${settled.filter(isWon).length} of ${settled.length} settled ${settled.length === 1 ? 'bet' : 'bets'}.`);
    if (before.length) {
      const change = made - sum(before, profit);
      lines.push(change === 0 ? "That's the same as the week before." : `That's ${formatMoney(Math.abs(change))} ${change > 0 ? 'better' : 'worse'} than the week before.`);
    }
    const sports = legStrikeRates(settled.flatMap((b) => b.legs), (l) => l.sport).filter((g) => g.total >= 2).sort((a, b) => b.rate - a.rate);
    if (sports.length) {
      const [best, worst] = [sports[0], sports.at(-1)];
      lines.push(best.rate === worst.rate
        ? `${sports.map((g) => `${g.name}: ${g.won} of ${g.total} legs won`).join('. ')}.`
        : `Your best sport was ${best.name}, with ${best.won} of ${best.total} legs won. The weakest was ${worst.name}, with ${worst.won} of ${worst.total}.`);
    }
  }
  const open = week.length - settled.length;
  if (open) lines.push(open === 1 ? '1 bet still needs a result.' : `${open} bets still need a result.`);
  return { from: addDays(sunday, -6), to: sunday, lines };
}

// ---- Instincts ----

const ENOUGH_TO_COMPARE = 10;
const ENOUGH_TO_JUDGE = 20;
const ENOUGH_OF_EACH = 5;
const BAND = 20;
/** Luck alone goes past this one time in twenty in each direction. */
const UNLIKELY = 1.645;

/** How well confidence matched results. Only counts bets that won or lost and were given a confidence. */
export function instincts(bets) {
  const rated = bets.filter((b) => isDecided(b) && b.confidence != null)
    .map((b) => ({ confidence: b.confidence, won: isWon(b), implied: Math.min(0.99, Math.max(0.01, 1 / betDecimal(b))), late: b.ratedLate }));
  if (rated.length < ENOUGH_TO_COMPARE) {
    return {
      rated: rated.length, bands: [],
      lines: ["Say how sure you are when you add a bet, or open an older one to rate it, and this will show how often you're right. " +
        `It starts at ${ENOUGH_TO_COMPARE} won or lost bets with a confidence, and you have ${rated.length || 'none'}.`],
    };
  }
  const bands = [...groupBy(rated, (r) => Math.floor((r.confidence - 1) / BAND))].sort(([a], [b]) => a - b).map(([i, group]) => {
    const won = group.filter((r) => r.won).length;
    return { label: `${i * BAND + 5} to ${(i + 1) * BAND}% sure`, won, total: group.length, rate: won / group.length, impliedRate: average(group.map((r) => r.implied)) };
  });
  return { rated: rated.length, bands, lines: [ranking(rated), calibration(rated), hindsight(rated), verdictOn(rated.filter((r) => !r.late))].filter(Boolean) };
}

/** How often `score` is higher for a winner than a loser, over every pair. Ties count half, so guessing gives 0.5. */
function winnersAhead(rated, score) {
  const won = rated.filter((r) => r.won);
  const lost = rated.filter((r) => !r.won);
  if (!won.length || !lost.length) return null;
  return sum(won, (w) => sum(lost, (l) => (score(w) > score(l) ? 1 : score(w) === score(l) ? 0.5 : 0))) / (won.length * lost.length);
}

function ranking(rated) {
  const yours = winnersAhead(rated, (r) => r.confidence);
  if (yours == null) return "All of these bets ended the same way, so there's nothing to compare yet.";
  return `Take any winner and any loser: you were surer of the winner ${percent(yours)} of the time. ` +
    `Guessing would get 50%, and going by the odds alone would get ${percent(winnersAhead(rated, (r) => r.implied))}.`;
}

function calibration(rated) {
  const sure = rated.map((r) => r.confidence / 100);
  const wonRate = rated.filter((r) => r.won).length / rated.length;
  const error = Math.sqrt(sum(sure, (s) => s * (1 - s))) / rated.length;
  const gap = average(sure) - wonRate;
  const reading = gap > 2 * error ? ' You tend to be surer than the results back up.' : gap < -2 * error ? ' You tend to win more than you expect.' : '';
  return `On average you were ${percent(average(sure))} sure, and ${percent(wonRate)} of the bets won.${reading}`;
}

function hindsight(rated) {
  const late = rated.filter((r) => r.late).length;
  return late === 0 ? null : `You rated ${late} of these ${rated.length} after the result was known. They count in the figures above, but not in the verdict below, because hindsight makes a guess look better.`;
}

/** Only for bets rated before their result. */
function verdictOn(rated) {
  const won = rated.filter((r) => r.won).length;
  if (rated.length < ENOUGH_TO_JUDGE || Math.min(won, rated.length - won) < ENOUGH_OF_EACH) {
    return `It's too soon to judge your instincts. That takes ${ENOUGH_TO_JUDGE} bets rated before the result, with at least ${ENOUGH_OF_EACH} wins and ${ENOUGH_OF_EACH} losses.`;
  }
  const z = beyondTheOdds(rated);
  if (z > UNLIKELY) return 'Your instincts look good. Even allowing for the odds, the bets you were surer of won more often, by more than luck usually explains.';
  if (z < -UNLIKELY) return 'Your instincts look off. Allowing for the odds, the bets you were surer of won less often, by more than luck usually explains.';
  return "Allowing for the odds, your surer bets haven't done differently enough from the rest to rule out luck.";
}

/** How far confidence goes with winning once the odds are accounted for, in standard errors. Instincts.kt explains the test. */
function beyondTheOdds(rated) {
  const wins = rated.filter((r) => r.won).length;
  let low = -10;
  let high = 10;
  const chancesAt = (shift) => rated.map((r) => 1 / (1 + Math.exp(-(Math.log(r.implied / (1 - r.implied)) + shift))));
  for (let i = 0; i < 50; i++) {
    const middle = (low + high) / 2;
    if (sum(chancesAt(middle), (c) => c) < wins) low = middle; else high = middle;
  }
  const chances = chancesAt(low);
  const weights = chances.map((c) => c * (1 - c));
  const total = (of) => rated.reduce((all, r, i) => all + of(r, i), 0);
  const centre = total((r, i) => weights[i] * r.confidence) / total((_, i) => weights[i]);
  const score = total((r, i) => (r.confidence - centre) * ((r.won ? 1 : 0) - chances[i]));
  const spread = total((r, i) => weights[i] * (r.confidence - centre) ** 2);
  return spread < 1e-9 ? 0 : score / Math.sqrt(spread);
}

// ---- The "Why use this app?" page. domain/About.kt has the same words. ----

export const ABOUT = {
  link: 'Why use this app?',
  headline: 'Wins are easy to remember. Losses are easy to forget.',
  intro: 'This app keeps count of both, so you know how your betting is really going.',
  reasons: [
    ['The real cost', "How much you've staked in total, and whether you're up or down."],
    ['Stay on top of it', "Small bets add up when it's a habit. Set a monthly limit and see how much of it is left."],
    ["What's working", 'Your results by sport and market, and how often you need to win to break even.'],
    ['Hardly any typing', 'Add a photo of a Sky Bet or bet365 slip and it fills in the bet for you to check.'],
  ],
  goodToKnow: [
    "For over 18s. This is a record of your betting, not a way to bet, and it isn't connected to any bookmaker.",
    'Picks and projections are estimates, not promises. Any bet can lose, so only bet what you can afford to lose.',
    "Your bets are saved on this device. You don't need an account.",
  ],
  help: 'If betting stops being fun, the National Gambling Helpline is free and open 24 hours a day.',
  helpline: '0808 8020 133',
};
