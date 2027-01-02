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
  // The long way bookmakers write a treble's price, as in 3.51/1.
  const toOne = /^(\d{1,5})(\.\d{1,3})\s*\/\s*1$/.exec(typed);
  if (toOne) return parseOdds(`${Number(toOne[1]) + 1}${toOne[2]}`);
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

/** Day or night mode, as in domain/Look.kt. Night is how the app looked before there was a choice. */
export const LOOKS = { DAY: 'Day', NIGHT: 'Night', AUTO: 'Auto' };
export const LOOK = { title: 'Day and night', detail: "Auto follows your phone's own light or dark setting." };

/** How prices are shown. They can be typed either way whichever is chosen. */
export const ODDS_FORMATS = { DECIMAL: 'Decimal (4.00)', FRACTION: 'Fractions (3/1)' };

/** The fractions bookmakers use, lowest first. */
const USUAL_PRICES = [
  ...('1/100 1/50 1/33 1/25 1/20 1/16 1/14 1/12 1/11 1/10 1/9 1/8 1/7 1/6 1/5 2/9 1/4 2/7 3/10 1/3 7/20 4/11 2/5 4/9 9/20 1/2 8/15 11/20 4/7 3/5 8/13 13/20 4/6 7/10 8/11 3/4 4/5 '
    + '5/6 17/20 9/10 10/11 19/20 20/21 1/1 21/20 11/10 6/5 5/4 13/10 11/8 7/5 6/4 8/5 13/8 17/10 7/4 9/5 15/8 2/1 21/10 11/5 9/4 12/5 5/2 13/5 11/4 14/5 3/1 '
    + '16/5 10/3 7/2 18/5 4/1 21/5 9/2 5/1 11/2 6/1 13/2 7/1 15/2 8/1 17/2 9/1').split(' ').map((text) => text.split('/').map(Number)).map(([num, den]) => ({ num, den })),
  ...Array.from({ length: 991 }, (_, i) => ({ num: i + 10, den: 1 })),
];
const fraction = ({ num, den }) => (num === den ? 'Evens' : `${num}/${den}`);
/** Whether `price` is what `odds` looks like once it's rounded to the places `price` has. */
const rounds = (odds, price) => 2 * Math.abs(odds.num * price.den - price.num * odds.den) <= odds.den;

/** A decimal price becomes the fraction a bookmaker would use for it, or 3.51/1 when there isn't one. */
export function fractionText(odds) {
  const { num, den } = odds;
  // Typed or printed as a fraction to begin with.
  if (num === den || (den !== 100 && den !== 1000)) return fraction(odds);
  const gap = (o) => Math.abs(decimalOf(o) - decimalOf(odds));
  const usual = USUAL_PRICES.filter((o) => rounds(o, odds)).sort((a, b) => gap(a) - gap(b))[0];
  if (usual) return fraction(usual);
  if (num > den) return `${num / den}/1`;
  for (let bottom = 2; bottom <= den; bottom++) {
    const top = Math.floor((2 * num * bottom + den) / (2 * den));
    if (top > 0 && rounds({ num: top, den: bottom }, odds)) return `${top}/${bottom}`;
  }
  return fraction(odds);
}

export const showOdds = (odds, format) => (format === 'FRACTION' ? fractionText(odds) : oddsText(odds));

/** combinedOdds in the chosen format. */
export function showCombined(odds, format) {
  const price = format === 'FRACTION' && (odds.length === 1 ? odds[0] : parseOdds(combinedOdds(odds)));
  return price ? fractionText(price) : combinedOdds(odds);
}

/** exactOdds, but in the chosen format where that doesn't shift the price. */
export function exactIn(odds, format) {
  const text = showOdds(odds, format);
  const back = parseOdds(text);
  return back && back.num * odds.den === odds.num * back.den ? text : exactOdds(odds);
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
export const showBetOdds = (bet, format) => (bet.boostedOdds ? showOdds(bet.boostedOdds, format) : showCombined(bet.legs.map((l) => l.odds).filter(Boolean), format));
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

export function moneyLine(bet, format) {
  const stake = `${formatMoney(bet.stakePence)} at ${showBetOdds(bet, format)}`;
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

/**
 * Where the total winnings came from, one line each. A lost bet pays nothing back, so its stake is never in here, and
 * cash outs and refunds are named apart from wins.
 */
export function winningsLines(bets) {
  const won = bets.filter(isWon);
  const paid = (status) => sum(bets.filter((b) => statusOf(b) === status), returned);
  const [cashedOut, refunded] = [paid('CASHED_OUT'), paid('VOID')];
  return [
    won.length ? `${formatMoney(sum(won, profit))} won + ${formatMoney(sum(won, (b) => b.stakePence))} stakes back` : null,
    won.length ? `from ${plural(won.length, 'winning bet')}` : 'No winning bets yet',
    cashedOut ? `+ ${formatMoney(cashedOut)} cashed out` : null,
    refunded ? `+ ${formatMoney(refunded)} refunded on void bets` : null,
  ].filter(Boolean);
}

/** The strike rate that would exactly break even at the prices taken. */
export function breakEvenRate(bets) {
  const decided = bets.filter(isDecided);
  return decided.length ? sum(decided, (b) => b.stakePence) / sum(decided, (b) => b.stakePence * betDecimal(b)) : null;
}

/** What each of the Overview's three figures means, in the order of their tiles. */
export function figureMeanings(s, needed) {
  const { strikeRate: rate, profitPence: made } = s;
  const decided = s.won + s.lost;
  const standing = rate > needed ? "so you're ahead" : rate < needed ? "so you're behind" : "so you're level";
  const each = formatMoney(Math.round((Math.abs(made) / s.stakedPence) * 100));
  return [
    `How often your bets win. ${decided ? `You've won ${s.won} of ${decided}.` : 'None have won or lost yet.'} Void and cashed out bets don't count.`,
    `How often you need to win to come out level. ${decided ? `At your odds, that's about ${plural(Math.ceil(needed * decided - 1e-9), 'win')} from ${plural(decided, 'bet')}. You've had ${s.won}, ${standing}.`
      : 'This starts once a bet has won or lost.'}`,
    `Your profit or loss for the money you've staked. ${!s.stakedPence ? 'This starts once a bet has a result.'
      : made === 0 ? `You staked ${formatMoney(s.stakedPence)} and you're exactly level.`
        : `You staked ${formatMoney(s.stakedPence)} and you're ${formatMoney(Math.abs(made))} ${made > 0 ? 'up' : 'down'}. That's ${each} ${made > 0 ? 'made' : 'lost'} for every £1.`}`,
  ];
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

/** Rolls the last 30 won or lost bets forward at the same win rate and pace, with what the odds would expect to compare. Null until there are 5 of them. */
export function project(bets, today) {
  const recent = inOrder(bets.filter((b) => isDecided(b) && b.date <= today)).slice(-PROJECTION_WINDOW);
  if (recent.length < PROJECTION_MINIMUM) return null;
  const n = recent.length;
  const won = recent.filter(isWon).length;
  const stake = average(recent.map((b) => b.stakePence));
  const payout = average(recent.map((b) => b.stakePence * betDecimal(b)));
  const fair = oddsRate(recent);

  const placed = bets.filter((x) => x.date <= today && x.date > addDays(today, -30));
  const firstDay = placed.map((x) => x.date).sort()[0];
  const perDay = firstDay ? placed.length / (dayNumber(today) - dayNumber(firstDay) + 1) : 0;
  const open = bets.filter((x) => !isSettled(x)).length;

  /** What `days` more days add to the profit made so far. Open bets are counted, because they will settle too. */
  const estimate = (days) => {
    const count = days === 0 ? 0 : Math.round(days * perDay) + open;
    // Half a win and half a loss keep the range open when every recent bet went the same way.
    const chances = winChances(count, won + 0.5, n - won + 0.5);
    const change = (wins) => Math.round(wins * payout - count * stake);
    const at = (share) => change(winsAt(chances, share));
    return {
      bets: count, stakedPence: Math.round(count * stake), expectedPence: change((count * won) / n), oddsPence: change(count * fair),
      lowPence: at(0.1), innerLowPence: at(0.25), innerHighPence: at(0.75), highPence: at(0.9),
      outcomes: chances.map((chance, wins) => ({ wins, chance, profitPence: change(wins) })),
    };
  };

  // Today counts as still to come only if nothing has been placed yet.
  const daysLeft = lengthOfMonth(today) - dayOfMonth(today) + (bets.some((x) => x.date === today) ? 0 : 1);
  const month = estimate(daysLeft);
  const soFar = sum(bets.filter((x) => x.date.slice(0, 7) === today.slice(0, 7)), profit);
  return {
    basedOn: n, won, strikeRate: won / n, isEarly: n < PROJECTION_WINDOW, oddsRate: fair, perDay,
    stakePence: Math.round(stake), exactStake: stake, payoutPence: payout, daysLeft, estimate,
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
    results: decided.slice(-RUN_STRETCH).map((b) => ({ date: b.date, won: isWon(b) })), current: run.length, oddsRate: rate, chance: chance(Math.max(1, run.length)), usual,
    usualCostPence: Math.round(usual * average(recent.map((b) => b.stakePence))),
    rows: [...shown].sort((x, y) => x - y).map((length) => ({ length, chance: chance(length), isCurrent: length === run.length && run.length >= 2 })),
    stakeInRunPence: run.length ? Math.round(average(run.map((b) => b.stakePence))) : null,
    stakeBeforePence: before.length ? Math.round(average(before.map((b) => b.stakePence))) : null,
  };
}

/** What a losing run does and doesn't say. It never hints that a win is due, because one isn't. */
export function runLines(r) {
  if (r.current < 2) return [`A losing run that long is normal at your odds. It would cost you about ${formatMoney(r.usualCostPence)}.`];
  const reading = r.chance >= 0.5 ? `At your odds, about ${losesInTen(r.oddsRate)} in 10 bets lose, so runs like this happen.`
    : r.chance >= 0.1 ? 'It could still just be bad luck.'
      : 'Bad luck alone rarely does this. Look at which bets are losing.';
  const [now, before] = [r.stakeInRunPence, r.stakeBeforePence];
  const stakes = before == null ? null
    : now > before * 1.05 ? `Your average stake has gone up from ${formatMoney(before)} to ${formatMoney(now)}, so this run is costing you more.`
      : "You haven't raised your stakes, which keeps the cost down.";
  return [`${reading} It doesn't mean a win is due.`, stakes].filter(Boolean);
}

/** What the forecast rests on, for a tile. */
export const paceNote = (p) => (p.won ? `If you keep winning ${percent(p.strikeRate)}` : 'If you keep losing');

/** What the forecast says. `total` is the profit so far. */
export function aheadLines(total, p) {
  const standing = total > 0 ? `${formatMoney(total)} up` : total < 0 ? `${formatMoney(-total)} down` : 'level';
  return [`You're ${standing} now. You've won ${p.won || 'none'} of your last ${p.basedOn} bets, and this carries on at that rate.`,
    p.isEarly && `${p.basedOn} bets is a small sample, so expect it to move around.`].filter(Boolean);
}

// ---- The long-term goal ----

export const GOAL = {
  title: 'My goal', set: 'Set a long-term goal', invite: 'Pick a profit to aim for and the rules you\'ll stick to, and see where that could lead.',
  next: 'You can move your goal, start again or leave it here.', below: 'Below your starting point', everyTenth: (goal) => `The app tells you at every ${shortMoney(Math.round(goal.pence / 10))} down, and suggests stopping at ${shortMoney(Math.round(goal.pence / 2))}.`,
  sticks: 'The forecast sticks to these.', noPromise: "Most people who bet lose over time, so a goal isn't a promise.",
  never: 'This is if you stick to your plan. It moves with your results and is never a guarantee.',
  paused: 'Paused. The forecast is hidden until you carry on.',
  outside: "You can still save it. It counts in your total, but the forecast won't use it.",
};
/** How many legs each kind of bet has. Null is any number. */
export const FOLDS = { 1: 'Singles', 2: 'Doubles', 3: 'Trebles', ANY: 'Any' };
const GOAL_YEARS = 3;
const GOAL_DAYS = GOAL_YEARS * 365;
const YEAR = 365;
/** More than anyone would place in a year, so that bets typed in all at once can't hold the page up. */
const YEAR_BETS = 4000;

/** A whole number of pounds goes without its pennies. */
export const shortMoney = (pence) => formatMoney(pence).replace(/\.00$/, '');
export const monthYear = (date) => `${monthName(date)} ${date.slice(0, 4)}`;

/** How a bet falls outside the goal's rules, or an empty list. A goal is `{ pence, stakePence, folds, lowWinPence, highWinPence, since, isPaused }`, where the last three rules can be null.
 * It can also have `start` (the first day whose bets count towards it, or null for every bet), `startOffset` (what that day had already made), `milestonePence`, `hits` (earlier goals reached),
 * `seenLevel` and `seenReached` (what the person has been told). */
export function ruleBreaks(goal, bet) {
  const win = Math.round(bet.stakePence * (betDecimal(bet) - 1));
  const { lowWinPence: low, highWinPence: high } = goal;
  return [
    bet.stakePence > goal.stakePence && `This stake is ${shortMoney(bet.stakePence)}. Your biggest is ${shortMoney(goal.stakePence)}.`,
    goal.folds != null && bet.legs.length !== goal.folds && `This has ${plural(bet.legs.length, 'leg')}. Your rule is ${FOLDS[goal.folds].toLowerCase()}.`,
    low != null && win < low && `This would win ${shortMoney(win)}. Your smallest win is ${shortMoney(low)}.`,
    high != null && win > high && `This would win ${shortMoney(win)}. Your biggest win is ${shortMoney(high)}.`,
  ].filter(Boolean);
}

const goalBets = (goal, bets) => (goal.start ? bets.filter((b) => b.date >= goal.start) : bets);

/** The profit that counts towards the goal. */
export const goalProgress = (goal, bets) => sum(goalBets(goal, bets), profit) - (goal.startOffset ?? 0);

/** The line for the goal's chart, which starts from £0 when the goal did. */
export const goalHistory = (goal, bets) => runningProfit(goalBets(goal, bets)).map((x) => ({ ...x, value: x.value - (goal.startOffset ?? 0) / 100 }));

/** The day `pence` was first reached by a bet on or after `from`, or null. It still counts if the profit has dropped since. */
export function reachedOn(goal, bets, pence, from = '') {
  const counted = inOrder(goalBets(goal, bets).filter(isSettled));
  let total = -(goal.startOffset ?? 0);
  for (const [i, bet] of counted.entries()) {
    total += profit(bet);
    // What the first day had already made only adds up once all of that day is in.
    const isPartDay = bet.date === goal.start && counted[i + 1]?.date === goal.start;
    if (total >= pence && bet.date >= from && !isPartDay) return bet.date;
  }
  return null;
}
export const goalReached = (goal, bets) => reachedOn(goal, bets, goal.pence, goal.since);

/** Each step on the way to the goal, with the day it was reached or null. */
export const goalMilestones = (goal, bets) => (!goal.milestonePence ? []
  : Array.from({ length: Math.ceil(goal.pence / goal.milestonePence) - 1 }, (_, i) => (i + 1) * goal.milestonePence).map((pence) => ({ pence, date: reachedOn(goal, bets, pence) })));
export const MOST_MILESTONES = 20;

/** How many tenths of the goal the profit is below the starting point. From STOP_LEVEL on, the app suggests stopping. */
export const lossLevel = (goal, progress) => (progress < 0 ? Math.floor((-progress * 10) / goal.pence) : 0);
export const STOP_LEVEL = 5;

/** What to tell someone who is `-progress` down. It never mentions winning it back as something to do. */
export function lossWords(goal, progress) {
  const down = shortMoney(-progress);
  const share = `That's ${Math.round((-progress * 100) / goal.pence)}% of your ${shortMoney(goal.pence)} goal`;
  return lossLevel(goal, progress) >= STOP_LEVEL
    ? { title: `You're ${down} down. Time to stop?`, text: `${share}, below where you started. If you stop now, you can't lose any more.`, isStop: true }
    : { title: `You're ${down} below your starting point`, text: `${share}. You don't have to win it back.`, isStop: false };
}
export const reachedWords = (goal, progress) => ({ title: `You reached ${shortMoney(goal.pence)}`, text: `${standingNow(goal, progress)} You can move your goal, start again from £0 or leave it there. The app keeps count of the goals you reach.` });

/** What to remember and what to say after the bets change: each further tenth of the goal below the start, and reaching the goal, are said once. `notice` is 'REACHED', 'LOSS' or null. */
export function goalCheck(goal, bets) {
  if (!goal || goal.isPaused) return { goal, notice: null };
  const progress = goalProgress(goal, bets);
  const level = lossLevel(goal, progress);
  const isReached = !!goalReached(goal, bets);
  const [seenLevel, seenReached] = [goal.seenLevel ?? 0, goal.seenReached ?? false];
  // Back at the start, so the next time below it is news again.
  const next = { ...goal, seenLevel: progress >= 0 ? 0 : Math.max(level, seenLevel), seenReached: isReached };
  const notice = level > seenLevel ? 'LOSS' : isReached && !seenReached ? 'REACHED' : null;
  return { goal: next.seenLevel === seenLevel && isReached === seenReached ? goal : next, notice };
}

const withHit = (goal, bets, isMoved) => {
  const date = goalReached(goal, bets);
  return date ? [...(goal.hits ?? []), { pence: goal.pence, date, isMoved }] : goal.hits ?? [];
};
/** A start from £0 today. What's already settled today stays out of it. */
export const startNow = (bets, today) => ({ start: today, startOffset: sum(bets.filter((b) => b.date >= today), profit) });
export const startAgain = (goal, bets, today) => ({ ...goal, ...startNow(bets, today), hits: withHit(goal, bets, false), seenLevel: 0, seenReached: false });
/** `next` is `goal` with its new amounts. Moving a goal that was reached keeps it in the count. */
export const moveGoal = (goal, next, bets) => ({ ...next, hits: next.pence > goal.pence ? withHit(goal, bets, true) : goal.hits ?? [], seenLevel: lossLevel(next, goalProgress(next, bets)) });
/** One more step of the same size: £100, £200, £300. */
export const nextGoal = ({ pence, hits = [] }) => pence + (hits.at(-1)?.isMoved && hits.at(-1).pence < pence ? pence - hits.at(-1).pence : pence);

/** How many bets in a row had lost before this one. Void, cashed out and open bets don't count either way. Bets on the same day go in the order they were added. */
export function lossesBefore(bets, bet) {
  const before = inOrder(bets.filter((b) => isDecided(b) && b.id !== bet.id && (b.date < bet.date || (b.date === bet.date && (bet.id == null || b.id < bet.id)))));
  return before.length - 1 - before.findLastIndex(isWon);
}

/** The bets outside the rules since the goal was set, by id, each with how many losses came just before it. */
export const outsideRules = (goal, bets) =>
  new Map(!goal || goal.isPaused ? [] : bets.filter((b) => b.date >= goal.since && ruleBreaks(goal, b).length).map((b) => [b.id, lossesBefore(bets, b)]));

/** Says only what happened. Why someone placed a bet is theirs to know. */
export const lossesNote = (losses) => (losses > 1 ? `The ${losses} bets before it lost.` : losses ? 'The bet before it lost.' : '');
export const outsideNote = (losses) => `Outside your rules. ${lossesNote(losses)}`.trim();

/** How the bets in `shown` kept to the rules since the goal was set, oldest first. What came before each is judged from `all`. */
export function rulesReport(goal, all, shown) {
  const marks = outsideRules(goal, all);
  const placed = inOrder(shown.filter((b) => b.date >= goal.since));
  const isOutside = (b) => marks.has(b.id);
  const isAfter = (b) => marks.get(b.id) > 0;
  const [inside, outside, after] = [(b) => !isOutside(b), isOutside, isAfter].map((test) => summarise(placed.filter(test)));
  const count = placed.filter(isOutside).length;
  const afterCount = placed.filter(isAfter).length;
  const lines = [count ? `${count} of your ${plural(placed.length, 'bet')} since you set your goal ${count === 1 ? 'was' : 'were'} outside your rules.${afterCount ? (count === 1 ? ' It came after a loss.' : ` ${afterCount} of those came after a loss.`) : ''}`
    : 'Every bet since you set your goal was inside your rules.'];
  if (outside.settled) {
    const made = outside.profitPence;
    lines.push(`${outside.settled === 1 ? 'The one outside is' : 'The ones outside are'} ${made ? `${made > 0 ? 'up' : 'down'} ${formatMoney(Math.abs(made))}` : 'level'}${outside.settled === 1 ? '' : ' in total'}.${outside.settled < 30 ? " That's too few results to say much." : ''}`);
  }
  return { kinds: placed.map((b) => (isAfter(b) ? 'after' : isOutside(b) ? 'outside' : 'inside')), count, afterCount, runCount: placed.filter((b) => marks.get(b.id) > 1).length, inside, outside, after, lines };
}

/** Profit for each £1 staked, so that bigger and smaller stakes can be compared. */
export const perPound = (summary) => (summary.returnOnStake == null ? '–' : formatMoney(Math.round(summary.returnOnStake * 100), true));

/** The first day `reaches` is true, looking up to GOAL_DAYS ahead, or null. */
function firstDay(reaches) {
  for (let day = 30; day <= GOAL_DAYS + 29; day += 30) {
    if (!reaches(day)) continue;
    let [before, after] = [day - 30, day];
    while (after - before > 1) {
      const middle = Math.floor((before + after) / 2);
      if (reaches(middle)) after = middle; else before = middle;
    }
    return after;
  }
  return null;
}

/**
 * Where the plan could lead. Every bet counts in the total, but only those inside the rules shape the forecast, at the stakes they had.
 * So nothing here ever shows a bigger stake getting there sooner. `days` is set only when the state is 'ON'.
 */
export function goalForecast(goal, bets, today) {
  const total = goalProgress(goal, bets);
  const inside = bets.filter((b) => !ruleBreaks(goal, b).length);
  const results = inside.filter((b) => isDecided(b) && b.date <= today).length;
  const p = project(inside, today);
  const reached = goalReached(goal, bets);
  const at = (state, days = null) => ({ state, total, results, p, days, reached });
  if (reached || total >= goal.pence) return at('REACHED');
  if (!p) return at('WAITING');
  if (!p.perDay) return at('IDLE');
  const { bets: count, expectedPence } = p.estimate(YEAR);
  if (!count || expectedPence <= 0) return at('OFF');
  const days = firstDay((day) => total + p.estimate(day).expectedPence >= goal.pence);
  return days ? at('ON', days) : at('FAR');
}

/** The days to the goal if results go well or badly, at the edges of the likely range. Null is not within GOAL_YEARS. */
export const goalRange = (goal, f) => ({
  good: firstDay((day) => f.total + f.p.estimate(day).highPence >= goal.pence),
  bad: firstDay((day) => f.total + f.p.estimate(day).lowPence >= goal.pence),
});

/** The chances of reaching the goal at some point in the next year, and of being down overall at the end of it. */
export function yearAhead(goal, f) {
  const { p, total } = f;
  const count = Math.min(YEAR_BETS, p.estimate(YEAR).bets);
  const [a, b] = [p.won + 0.5, p.basedOn - p.won + 0.5];
  /** `next` is the chance that the next bet wins, after `wins` from `placed`. */
  const walk = (next) => {
    const change = (wins, placed) => total + wins * p.payoutPence - placed * p.exactStake;
    // Each list holds the chance of every number of wins so far. The first drops those that have got there.
    let [trying, all] = [[1], [1]];
    let reach = 0;
    for (let placed = 0; placed < count; placed++) {
      const step = (from) => {
        const to = Array(placed + 2).fill(0);
        from.forEach((chance, wins) => {
          const win = chance * next(wins, placed);
          to[wins + 1] += win;
          to[wins] += chance - win;
        });
        return to;
      };
      all = step(all);
      trying = step(trying).map((chance, wins) => {
        if (change(wins, placed + 1) < goal.pence) return chance;
        reach += chance;
        return 0;
      });
    }
    return { reach, down: sum(all.map((chance, wins) => (change(wins, count) < 0 ? chance : 0)), (x) => x) };
  };
  // The strike rate is itself uncertain, and each result says a little more about it.
  return { yours: walk((wins, placed) => (a + wins) / (a + b + placed)), normal: walk(() => p.oddsRate) };
}

/** Never 0 or 10 in 10, because nothing is certain. */
export const inTen = (chance) => (chance < 0.05 ? 'Under 1 in 10' : chance > 0.95 ? 'Over 9 in 10' : `${Math.min(9, Math.max(1, Math.round(chance * 10)))} in 10`);

/** The big words at the top of the goal's page. */
export function goalHeadline(goal, f, today) {
  return { REACHED: 'You got there', WAITING: 'Not yet', IDLE: 'No recent bets', OFF: 'Not on course', FAR: `Over ${GOAL_YEARS} years`, ON: f.days && monthYear(addDays(today, f.days)) }[f.state];
}

const longDate = (date) => `${dayOfMonth(date)} ${monthYear(date)}`;
const standingNow = (goal, total) => `You're ${total > 0 ? `${formatMoney(total)} up` : total < 0 ? `${formatMoney(-total)} down` : 'level'}${goal.start ? ` since ${longDate(goal.start)}` : ''}.`;

/** What goes under it: what it's for, then a line or two on what it rests on. */
export function goalLines(goal, f) {
  const aim = shortMoney(goal.pence);
  const standing = standingNow(goal, f.total);
  const record = f.p && `You've won ${f.p.won || 'none'} of your last ${f.p.basedOn} bets`;
  const early = f.p?.isEarly && f.state !== 'REACHED' && f.state !== 'IDLE' ? `It will jump about until you have ${PROJECTION_WINDOW} results.` : '';
  switch (f.state) {
    case 'REACHED': return [`Your goal was ${aim} profit`, `${f.reached ? `You got there on ${longDate(f.reached)}. ` : ''}${standing}`];
    case 'WAITING': return [`For ${aim} profit`, `${standing} The forecast starts after ${PROJECTION_MINIMUM} results inside your rules. You have ${f.results || 'none'}.`];
    case 'IDLE': return [`For ${aim} profit`, `${standing} There's no rush. The forecast comes back when you add a bet inside your rules.`];
    case 'OFF': return [`For ${aim} profit at your current win rate`, [`${standing} ${record}. That isn't enough to make money at your odds.`, early].filter(Boolean).join(' ')];
    default: return [`Where your plan could lead: ${aim} profit`, [`${standing} ${record}, and this carries on at that rate.`, early].filter(Boolean).join(' ')];
  }
}

/** The line under the bar on the Overview. */
export function goalNote(goal, f, today) {
  const date = f.state === 'ON' && monthYear(addDays(today, f.days));
  return { REACHED: 'You got there.', WAITING: `The forecast starts after ${PROJECTION_MINIMUM} results inside your rules.`, IDLE: 'The forecast comes back when you add a bet.', OFF: 'Not on course at your current win rate.',
    FAR: `Over ${GOAL_YEARS} years away at your current win rate.`, ON: f.p?.isEarly ? `Rough guess: ${date}. Not a guarantee.` : `${date} if you stick to your plan. Not a guarantee.` }[f.state];
}

/** What the rules ask for, once both wins are filled in. */
export function goalTakes(stakePence, lowWinPence, highWinPence, format) {
  const price = (win) => showOdds(parseOdds((1 + win / stakePence).toFixed(2)) ?? { num: 1, den: 100 }, format);
  const need = guideNeed({ num: lowWinPence + highWinPence, den: 2 * stakePence });
  const range = lowWinPence === highWinPence ? `A ${shortMoney(lowWinPence)} win from ${shortMoney(stakePence)} is ${price(lowWinPence)}.`
    : `A ${shortMoney(lowWinPence)} to ${shortMoney(highWinPence)} win from ${shortMoney(stakePence)} is ${price(lowWinPence)} to ${price(highWinPence)}.`;
  return `${range} You need to win ${need.short === ODDS_GUIDE.often ? need.short : `about ${need.short.replace(/^just (over|under) /, '')}`} just to come out level.`;
}

// ---- Filters ----

export const PRESETS = {
  ALL: 'All time', LAST_7: 'Last 7 days', LAST_30: 'Last 30 days', LAST_90: 'Last 90 days', THIS_MONTH: 'This month', CUSTOM: 'Custom dates',
};
export const FRACTION_BANDS = { UNDER_4: 'Under 3/1', TARGET: '3/1 to 4/1', OVER_5: 'Over 4/1' };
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

/** Shown under every pick, because its prices are typical ones and not any bookmaker's. */
export const ROUGH_ODDS = "These are rough market odds, not your bookmaker's exact prices. Yours will be a bit different, so check them before you bet.";
/** What a new bet filled in from a pick says at the top. */
export const PICK_FILLED_IN = 'Filled in from the pick, with rough odds. Change them to the exact odds your bookmaker gave you.';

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
    headline(summary), form(decided), losses(decided),
    legReport('Sports', decided, (l) => l.sport), legReport('Markets', decided, (l) => l.market),
    trust(decided),
  ].filter(Boolean);
}

function headline(s) {
  return { id: 'stand', title: 'So far', text: `You staked ${formatMoney(s.stakedPence)} and got ${formatMoney(s.returnedPence)} back.` };
}

function tooEarly(decided) {
  return { id: 'early', title: 'More to come', text: `The other pages open after ${PROJECTION_MINIMUM} results. You have ${decided.length || 'none'}.` };
}

function form(decided) {
  if (decided.length < FORM) return null;
  const recent = decided.slice(-FORM);
  const recentWon = recent.filter(isWon).length;
  const earlier = decided.slice(0, -FORM);
  let compare = '';
  if (earlier.length >= FORM) {
    compare = ` Before that you won about ${Math.round(earlier.filter(isWon).length / earlier.length * 10)} in 10.`;
  }
  const made = sum(recent, profit);
  const outcome = made > 0 ? `and made ${formatMoney(made)}` : made < 0 ? `and lost ${formatMoney(-made)} overall` : 'and came out level';
  return { id: 'form', title: `Your last ${FORM} bets`, text: `You won ${recentWon} ${outcome}.${compare}` };
}

/** One line on what stands out about these results, from the first situation that fits. Null when none does. */
export function situation(bets) {
  const decided = bets.filter(isDecided);
  if (!decided.length) return bets.some(isSettled) ? 'No bet has won or lost yet, so this is all cash outs and refunds.' : null;
  const n = decided.length;
  const wins = decided.filter(isWon);
  const made = sum(decided, profit);
  if (n < 2) return null;
  if (wins.length === n) return 'Every bet has won so far. Nobody keeps that up, so keep your stakes steady.';
  if (!wins.length) {
    const rate = oddsRate(decided);
    return (1 - rate) ** n >= 0.1 ? `No wins yet. At your odds, about ${losesInTen(rate)} in 10 bets lose, so a slow start is common.`
      : 'No wins yet. Bad luck alone rarely does that at your odds, so look at which bets are losing.';
  }
  // What the same bets would have made with one stake on all of them.
  const level = sum(decided, (b) => (isWon(b) ? betDecimal(b) - 1 : -1));
  if (made < 0 && level > 0) return "You'd be up if every stake had been the same. Your bigger stakes went on bets that lost.";
  if (made > 0 && level < 0) return "You'd be down if every stake had been the same. Your bigger stakes happened to land on winners.";
  if (made > 0 && wins.length > 1) {
    const best = Math.max(...wins.map(profit));
    return best >= made ? `One win made the difference. Without your best, ${formatMoney(best, true)}, you wouldn't be up.`
      : wins.length > 2 ? 'Your profit is spread over several wins, not one big one.' : null;
  }
  if (made >= 0 || n < PROJECTION_MINIMUM) return null;
  const cut = 1 - average(decided.map((b) => FAIR_SHARE ** b.legs.length));
  return -made / sum(decided, (b) => b.stakePence) <= cut ? "Being a little down is usual, because bookmakers keep a cut of every bet."
    : "Your loss is bigger than the bookmaker's cut would explain. It could be bad luck, so see which sports lose most.";
}

/** Never "0 in 10" or "10 in 10", because nothing is certain. */
const losesInTen = (rate) => Math.min(9, Math.max(1, Math.round((1 - rate) * 10)));

function losses(decided) {
  // Only bets with every leg settled can say how many legs let them down.
  // A single can only lose one way, so it has nothing to say here.
  const lost = decided.filter((b) => statusOf(b) === 'LOST' && b.legs.length > 1 && b.legs.every((l) => l.result !== 'PENDING'));
  if (!lost.length) return null;
  const byOne = lost.filter((b) => b.legs.filter((l) => l.result === 'LOST').length === 1).length;
  const reading = lost.length < 5 ? '' : byOne * 2 >= lost.length ? " That's the usual way for a bet with several legs to lose." : ' Most had two or more losing legs.';
  return { id: 'losses', title: 'How your bets lose', text: `${byOne} of ${plural(lost.length, decided.some((b) => b.legs.length < 2) ? 'losing multiple' : 'losing bet')} had just one losing leg.${reading}` };
}

/** How legs did against what their odds expected, most legs first. Legs without a price of their own can't be compared. */
export function legGroups(bets, key) {
  const settled = bets.filter(isDecided).flatMap((b) => b.legs).filter((l) => l.odds && legDecided(l));
  return [...groupBy(settled, (l) => key(l).trim() ? key(l) : 'Not set')]
    .map(([name, legs]) => ({ name, won: legsWon(legs), total: legs.length, rate: legsWon(legs) / legs.length, expected: sum(legs, (l) => 1 / decimalOf(l.odds)) }))
    .sort((a, b) => b.total - a.total || (a.name < b.name ? -1 : 1));
}

function legReport(title, decided, key) {
  const all = legGroups(decided, key);
  if (!all.length) return null;
  // Compared with what the prices expected, because a leg at 1.50 should win more often than one at 3.00.
  const groups = all.filter((g) => g.total >= ENOUGH_LEGS).sort((a, b) => (b.won - b.expected) / b.total - (a.won - a.expected) / a.total);
  const id = title.toLowerCase();
  const what = id.slice(0, -1);
  const legs = decided.every((b) => b.legs.length === 1) ? 'bets' : 'legs';
  if (!groups.length) return { id, title, text: `No ${what} has ${ENOUGH_LEGS} settled ${legs} yet.` };
  if (groups.length === 1) return { id, title, text: `${groups[0].name} is the only ${what} with ${ENOUGH_LEGS} settled ${legs} so far.` };
  const best = groups[0];
  return { id, title, best: best.name, text: `${best.won} of ${best.total} ${legs} won. At those odds, about ${Math.round(best.expected)} is normal.` };
}

function trust(decided) {
  const needed = breakEvenRate(decided);
  const n = decided.length;
  const won = decided.filter(isWon).length;
  const above = won > needed * n;
  // The chance of a result at least this good (or bad) if the true strike rate only just broke even.
  let chance = 0;
  for (let k = above ? won : 0; k <= (above ? n : won); k++) chance += binomial(n, k, needed);
  const couldBeLuck = chance > 0.05;
  const text = couldBeLuck ? (above ? "You win more often than you need to, but it's too soon to rule out luck." : 'You win less often than you need to, but it could just be bad luck.')
    : above ? "Luck alone rarely does this well. It's still no promise for the next bet." : 'Bad luck alone rarely does this.';
  return { id: 'luck', couldBeLuck, title: 'Luck or skill', text };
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
    lines.push(`You won ${settled.filter(isWon).length} of ${plural(settled.length, 'bet')}.`);
    if (before.length) {
      const change = made - sum(before, profit);
      lines.push(change === 0 ? "That's the same as the week before." : `That's ${formatMoney(Math.abs(change))} ${change > 0 ? 'better' : 'worse'} than the week before.`);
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
      rated: rated.length, bands: [], verdict: 'Not yet',
      lines: [`Say how sure you are when you add a bet. This starts after ${ENOUGH_TO_COMPARE} rated results, and you have ${rated.length || 'none'}.`],
    };
  }
  const bands = [...groupBy(rated, (r) => Math.floor((r.confidence - 1) / BAND))].sort(([a], [b]) => a - b).map(([i, group]) => {
    const won = group.filter((r) => r.won).length;
    return { label: `${i * BAND + 5} to ${(i + 1) * BAND}% sure`, won, total: group.length, rate: won / group.length, impliedRate: average(group.map((r) => r.implied)) };
  });
  const [verdict, reading] = verdictOn(rated.filter((r) => !r.late));
  return { rated: rated.length, bands, verdict, lines: [reading, calibration(rated), hindsight(rated)].filter(Boolean) };
}

function calibration(rated) {
  const sure = rated.map((r) => r.confidence / 100);
  const wonRate = rated.filter((r) => r.won).length / rated.length;
  return `On average you were ${percent(average(sure))} sure, and ${percent(wonRate)} won.`;
}

function hindsight(rated) {
  const late = rated.filter((r) => r.late).length;
  return late === 0 ? null : `${late} ${late === 1 ? 'was' : 'were'} rated after the result, so the answer above leaves ${late === 1 ? 'it' : 'them'} out.`;
}

/** The answer and one line on it. Only for bets rated before their result. */
function verdictOn(rated) {
  const won = rated.filter((r) => r.won).length;
  if (rated.length < ENOUGH_TO_JUDGE || Math.min(won, rated.length - won) < ENOUGH_OF_EACH) {
    return ['Too soon to say', `It takes ${ENOUGH_TO_JUDGE} bets rated before the result, with ${ENOUGH_OF_EACH} wins and ${ENOUGH_OF_EACH} losses.`];
  }
  const z = beyondTheOdds(rated);
  if (z > UNLIKELY) return ['It looks good', 'Your surer bets win more often, even allowing for their odds.'];
  if (z < -UNLIKELY) return ['It looks off', 'Your surer bets win less often, even allowing for their odds.'];
  return ['Too close to call', "Being surer hasn't made much difference so far."];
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

/** Leads a new person to their first bet. The same words as domain/FirstSlip.kt. */
export const FIRST_SLIP = {
  openBets: { count: 'Step 1 of 3', title: 'Add your first bet', detail: 'A screenshot of your slip does the typing for you. Tap Bets to start.' },
  pickPhoto: { count: 'Step 2 of 3', title: 'Pick a photo of your bet slip', detail: 'Tap here and choose a screenshot of it.' },
  save: { count: 'Step 3 of 3', title: 'Check it, then save', detail: 'Make sure it matches your slip, then tap Save bet at the bottom.' },
  misread: "Some bet slips might not be read properly. If yours isn't, send the picture to the developer so it can be fixed. Hide anything personal first.",
  type: "I'll type it in",
  skip: 'Skip',
  show: 'Show me how to add a bet',
};

export const ABOUT = {
  link: 'Why use this app?',
  headline: 'Wins are easy to remember. Losses are easy to forget.',
  intro: 'This app keeps count of both, so you know how your betting is really going.',
  reasons: [
    ['The real cost', "How much you've staked in total, and whether you're up or down."],
    ['Stay on top of it', "Small bets add up when it's a habit. Set a monthly limit and see how much of it is left."],
    ["What's working", 'Your results by sport and market, and how often you need to win to break even.'],
    ['Hardly any typing', 'Add a photo of your bet slip and it fills in the bet for you to check.'],
  ],
  goodToKnow: [
    "For over 18s. This is a record of your betting, not a way to bet, and it isn't connected to any bookmaker.",
    'Picks and projections are estimates, not promises. Any bet can lose, so only bet what you can afford to lose.',
    "Your bets are saved on this device. You don't need an account.",
  ],
  help: 'If betting stops being fun, the National Gambling Helpline is free and open 24 hours a day.',
  helpline: '0808 8020 133',
  share: 'Share this app',
  shareText: "I use this to keep track of my bets. It's free and for over 18s. Open the link, then pick iPhone or Android.",
  installPage: 'https://nmeaden.github.io/betting-tracker-updates/',
};

// ---- The "Guide" page: how often a bet has to win to break even at its odds. domain/OddsGuide.kt has the same sums and words. ----

export const ODDS_GUIDE = {
  title: 'Odds guide',
  check: 'What do these odds need?',
  odds: 'Odds',
  hint: "Type in the odds you're offered to see how often the bet has to win.",
  problem: 'Odds should look like 1.62 or 8/13.',
  means: "That's just to get your money back over time. Do you really think it wins more often than that?",
  notPrediction: "This isn't a prediction. It doesn't say how likely the bet is to win.",
  intro: 'The shorter the odds, the more often a bet has to win to break even.',
  often: 'almost every time',
  explanations: [
    ['Is this the chance of winning?', [
      "No. It's how often bets at these odds have to win for you to get your money back over time. It doesn't say how likely your bet is to win.",
      'The bookmaker keeps a cut in the price, so bets usually win a little less often than their odds need.',
    ]],
    ['So is my bet worth it?', [
      'Ask if it would really win more often than the odds need. Only you can judge that, and nobody knows for certain.',
      "A feeling isn't much to go on. If you can't say why it would win that often, it's fine to leave it.",
    ]],
    ['How do three legs add up?', [
      "A treble pays more, so it doesn't have to win as often. If each leg has to win 2 times in 3, all three together have to win about 3 times in 10.",
      "It's also harder to land, because one losing leg loses the whole bet.",
    ]],
    ['What about the daily pick?', [
      'Tap “Why these?” on a pick to see the chance we give each leg. It comes from research, such as past results and team news.',
      "It's still an estimate, so it can be wrong.",
    ]],
  ],
  zones: [
    { title: 'Common for one leg', odds: ['1/4', '1/3', '1/2', '4/6', '1/1'] },
    { title: 'Common for a treble', odds: ['2/1', '3/1', '4/1'] },
    { title: 'Long shots', odds: ['9/1', '20/1'] },
  ],
};

const SIMPLE = [...[2, 3, 4, 5, 10].flatMap((of) => Array.from({ length: of - 1 }, (_, i) => [i + 1, of])), [19, 20]];

/** How often a bet has to win to break even, in words like "just over 1 time in 2". */
export function guideNeed(odds) {
  const rate = 1 / decimalOf(odds);
  const say = (lead, wins, of) => ({ rate, short: `${lead}${wins} in ${of}`, long: `${lead}${wins} ${wins === 1 ? 'time' : 'times'} in ${of}` });
  if (rate > 0.95) return { rate, short: ODDS_GUIDE.often, long: ODDS_GUIDE.often };
  if (rate < 0.1) return say('', 1, Math.round(decimalOf(odds)));
  const far = ([wins, of]) => Math.abs(wins / of - rate);
  // The first of any that are equal, so 3 in 5 comes before 6 in 10.
  const [wins, of] = SIMPLE.reduce((best, next) => (far(next) < far(best) ? next : best));
  const gap = rate - wins / of;
  return say(Math.abs(gap) <= 0.005 ? '' : gap > 0 ? 'just over ' : 'just under ', wins, of);
}

// ---- The top bar, and the cards that go with it. As in domain/HeaderBar.kt. ----

/** The page's name, then the profit for the week, the month and all time. Only the name until a bet has a result. */
export function titleViews(name, bets, today) {
  const settled = bets.filter(isSettled);
  if (!settled.length) return [{ label: '', value: name }];
  const since = (day) => formatMoney(sum(settled.filter((b) => b.date >= day), profit), true);
  return [{ label: '', value: name }, { label: 'This week', value: since(periodStart('WEEK', today)) }, { label: 'This month', value: since(periodStart('MONTH', today)) }, { label: 'All time', value: since('') }];
}

/** The lines of the slip that pulls down from the bar. */
export function monthSlip(bets, limit, today) {
  const month = bets.filter((b) => b.date.slice(0, 7) === today.slice(0, 7));
  return [
    { label: `Bets in ${monthName(today)}`, value: String(month.length) },
    { label: 'Won', value: `${month.filter((b) => statusOf(b) === 'WON').length} of ${month.filter(isDecided).length}` },
    { label: 'Staked', value: formatMoney(sum(month, (b) => b.stakePence)) },
    { label: 'Profit', value: formatMoney(sum(month, profit), true) },
    ...(limit ? [{ label: 'Left of your limit', value: formatMoney(Math.max(0, limit.pence - limitUsed(limit, bets, today))) }] : []),
  ];
}

export const RECENT = { title: 'Last five', note: 'Newest on the right. Tap one to see the bet.' };
/** The last few results, oldest first. */
export const recentForm = (bets) => bets.filter(isSettled).sort((a, b) => (a.date === b.date ? a.id - b.id : a.date < b.date ? -1 : 1)).slice(-5);

/** What the ring on the monthly limit card shows. */
export function limitMeaning(kind, today) {
  const full = `It's full again on 1 ${monthName(addDays(`${today.slice(0, 7)}-01`, 31))}.`;
  return kind === 'STAKED' ? `The ring is how much of your limit is left to stake. Each bet takes some away, won or lost. ${full}`
    : `The ring is how much you can still lose before your limit. Losses take some away and wins put it back. ${full}`;
}

/** Covers every amount of money, along with whether it's up or down. */
export const hideMoney = (text) => text.replace(/[+-]?\u2060?£[\d,]+(\.\d+)?/g, '£••');
