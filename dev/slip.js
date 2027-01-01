// Turns the lines of text found in a slip photo into a bet. The rules match SlipReader.kt, OnePriceReader.kt, DabbleReader.kt,
// MidniteReader.kt and Bet365Reader.kt in the Android app, so change them together. A line is {text, left, top, right, bottom}, in pixels.
import { RESULTS, decimalOf, isDate, parseMoney, parseOdds } from './domain.js';

export const middle = (line) => Math.trunc((line.top + line.bottom) / 2);
export const height = (line) => line.bottom - line.top;
const sameRow = (a, b) => Math.abs(middle(a) - middle(b)) < Math.max(height(a), height(b));
const byTop = (a, b) => a.top - b.top;
const hasLetter = (text) => /\p{L}/u.test(text);
export const letters = (text) => (text.match(/\p{L}/gu) ?? []).length;
const whole = (regex) => new RegExp(`^(?:${regex.source})$`, regex.flags);
const is = (line, word) => line.text.toLowerCase() === word.toLowerCase();
const startsWith = (line, word) => line.text.toLowerCase().startsWith(word.toLowerCase());
const resultCalled = (text) => Object.keys(RESULTS).find((key) => RESULTS[key].toLowerCase() === text.toLowerCase());
/** The first answer that isn't null. */
function firstOf(list, of) {
  for (const item of list) {
    const found = of(item);
    if (found != null) return found;
  }
  return null;
}

/** Text readers often take "@" for one of these. */
const MISREAD_AT = /[©®]/g;
const HEADER = /\b(single|double|treble)\b\D*(\d+[.,]\d+)/i;
const LEG_PRICE = /^(.*?)@?\s*(\d{1,3}[.,]\d{2}|\d{1,3}\/\d{1,3}|evens)$/i;
/** Buttons, dates and other text on a slip that is never part of a leg. */
const NOISE = whole(/(re-?use selections?|(show|hide) selection info|share|edit( bet)?|(watch )?live|in-?play|enter stake|odds|(today|tomorrow|mon|tue|wed|thu|fri|sat|sun)\b.{0,20}|\d{1,2} [a-z]{3,9}( \d{4})?( at)?( \d{1,2}:\d{2})?)/i);
/** Prices next to these words are money or totals, not a leg. */
const NOT_A_LEG = /£|\b(returns?|stake|odds|cash ?out|fold|treble|double(?!\s+chance))\b/i;
const MARKET_WORDS = /\b(result|winner|score|scorer|goals?|handicap|total|over|under|chance|draw no bet|money ?line|spread|points|betting|sets?|180s?|checkout|touchdown|corners|cards|half)\b/i;
const MONEY = /(\d[\d,]*\.\d{2})$/;
const DATE = /(\d{1,2})\s*([A-Za-z]{3,9})\s*(\d{4})/;
const FIXTURE = /\s(@|v|vs)\s+(?=\d*[a-z])/i;
const SCORE_OR_CLOCK = whole(/(FT|HT|AET|Pens|Q\d|OT|\d{1,3}['’)]|\d{1,3}|\d{1,2}:\d{2}.*)/i);
const FOLD = whole(/(\d{1,2})[ -]?folds?\b.*/i);
const FOOTER = whole(/(Bet ID|Placed|Settled|Cash ?Out|Potential Returns|\d{1,2}[ -]?Folds?|Treble|Double(?!\s+Chance))\b.*/i);

/** Reads a Sky Bet, bet365, Dabble or Midnite slip. Null when it doesn't look like any of them. Anything unclear is left out for the person to fill in. */
export function readSlip(lines) {
  const clean = lines.map((l) => ({ ...l, text: l.text.replace(MISREAD_AT, '@').trim() })).filter((l) => l.text).sort(byTop);
  const sorted = joinTeams(clean);
  return readDabbleSlip(clean) ?? readMidniteSlip(clean) ?? readBet365Slip(sorted) ?? readBetslip(sorted) ?? readSkyBetSlip(sorted) ?? readOnePriceSlip(sorted);
}

/** A match being played is on two lines: "New Orleans Pelicans" and then "@ Brooklyn Nets". */
function joinTeams(sorted) {
  const joined = [];
  for (const line of sorted) {
    const at = /^(@|v|vs)\s+\p{L}/iu.test(line.text)
      ? joined.findLastIndex((l) => hasLetter(l.text) && Math.abs(l.left - line.left) < height(line) && line.top >= middle(l) && line.top - l.bottom < height(line) * 2) : -1;
    if (at < 0) joined.push(line);
    else joined[at] = { ...joined[at], text: `${joined[at].text} ${line.text}`, right: Math.max(joined[at].right, line.right), bottom: line.bottom };
  }
  return joined;
}

const price = (text) => parseOdds(text.replace(',', '.'));

// ---- Sky Bet before a bet is placed, or just after ----

/** A price at the end of a line, perhaps followed by the X that removes the leg. */
const PRICE_AT_END = /^(.*?)(?:^|\s)(\d{1,3}[.,]\d{2}|\d{1,3}\/\d{1,3}|evens)(?:\s+[x×])?$/i;

/**
 * Each leg is its selection, then "Market - Match", which can carry on underneath, with the price over on the right. So
 * between two of those middle lines, the last line is the next selection and any before it finish the match. Null when the
 * legs have no prices, as in a BuildABet.
 */
function readBetslip(sorted) {
  // Once a bet is placed its prices are written "@ 1.91", and it's laid out differently.
  if (sorted.some((l) => /^@\s?\d+\.\d\d$/.test(l.text))) return null;
  const prices = [];
  const withoutPrices = sorted.flatMap((line) => {
    const [, before, odds] = PRICE_AT_END.exec(line.text) ?? [];
    if (!odds || !price(odds) || NOT_A_LEG.test(before)) return [line];
    prices.push({ ...line, odds: price(odds) });
    return letters(before) >= 3 ? [{ ...line, text: before.trim() }] : [];
  });
  // A price with its dot misread, as in "1:57" or "157", when it's in line with the others.
  for (const line of withoutPrices) {
    const [, pounds, pence] = /^(\d)[:;,\s]?(\d\d)$/.exec(line.text) ?? [];
    if (pounds && prices.some((l) => l.left < line.right && l.right > line.left)) prices.push({ ...line, odds: price(`${pounds}.${pence}`) });
  }
  prices.sort(byTop);
  // The buttons that remove a leg are to the right of the prices.
  const edge = Math.max(0, ...prices.map((l) => l.right));
  const lines = withoutPrices.filter((l) => (l.left < edge && letters(l.text) >= 3) || NOT_A_LEG.test(l.text));
  // The match can be cut short on the first line, even before its "@".
  const isDetail = (line, i) => {
    const cut = dashes(line.text).at(-1);
    return cut !== undefined && FIXTURE.test(` ${line.text.slice(cut.index + cut[0].length)} ${lines[i + 1]?.text ?? ''}`);
  };
  const isEnd = (line) => FOOTER.test(line.text) || foldSize(line.text) !== null || NOT_A_LEG.test(line.text);
  const details = lines.flatMap((line, i) => (isDetail(line, i) ? [i] : []));
  if (!details.length) return null;
  // A price that belongs to none of those is a leg whose middle line had its dash or "v" misread. It's under the selection.
  const isTaken = (line) => details.some((at) => at > 0 && middle(line) >= lines[at - 1].top && middle(line) <= lines[at].bottom + height(lines[at]));
  for (const line of prices.filter((l) => !isTaken(l))) {
    const at = lines.findIndex((l) => sameRow(l, line) && !isEnd(l)) + 1;
    if (at > 0 && at < lines.length && !isEnd(lines[at]) && !details.includes(at) && !details.includes(at - 1)) details.push(at);
  }
  details.sort((a, b) => a - b);
  let end = lines.findIndex((line, i) => i > details.at(-1) && isEnd(line));
  if (end < 0) end = lines.length;
  const legs = details.map((at, i) => {
    const selection = lines[at - 1];
    const next = details[i + 1] ?? end + 1;
    if (!selection || (i > 0 && at - 1 === details[i - 1])) return null;
    const until = lines[next - 1]?.top ?? Infinity;
    const [marketText, match] = marketAndMatch(lines[at].text);
    const market = marketFrom(marketText, selection.text);
    const event = withVersus([match, ...lines.slice(at + 1, next - 1).map((l) => l.text)].join(' ').trim());
    return {
      selection: selection.text, market, event, odds: prices.find((l) => middle(l) >= selection.top && middle(l) < until)?.odds ?? null,
      result: 'PENDING', sport: guessSport(event, market, `${market} ${selection.text}`),
    };
  });
  if (legs.includes(null) || legs.filter((l) => l.odds).length * 2 < legs.length) return null;

  const totalOdds = totalUnderOdds(sorted);
  const returns = amountFor(sorted, 'Potential Returns');
  // The typed stake sits in a box that text readers miss, but the returns give it away. They are rounded, so this is too.
  const worked = totalOdds && returns ? Math.round(returns / decimalOf(totalOdds) / 10) * 10 : null;
  return {
    legs, expectedLegs: Math.max(legs.length, foldSize(lines[end]?.text ?? '') ?? 0), totalOdds,
    stakePence: amountFor(sorted, 'Stake') || worked || null, placed: placedOn(sorted), cashOutPence: null, bookmaker: null,
  };
}

const MARKET_FIRST = /^(double chance|(?:full time|match) result|draw no bet|both teams to score|win match(?: including overtime)?|to (?:score|record) \d+\+ \w+)\W+/i;

/** Splits "Double Chance - Aberdeen v Motherwell", even when the dash was missed or read as something else. */
function marketAndMatch(text) {
  const cut = dashes(text).at(-1) ?? /\s[~=_.•·|]\s/.exec(text) ?? null;
  if (cut) return [text.slice(0, cut.index), text.slice(cut.index + cut[0].length)];
  const known = MARKET_FIRST.exec(text);
  if (known) return [known[1], text.slice(known[0].length)];
  return FIXTURE.test(text) ? ['', text] : [text, ''];
}

/** Puts back a "v" or "@" that was misread, or run together with a team's name. */
function withVersus(match) {
  if (FIXTURE.test(match)) return match;
  for (const lost of [/\s[yuw]\s(?=\p{Lu})/iu, /\sv(?=\p{Lu})/u, /(?<=\p{Ll})v\s(?=\p{Lu})/u]) if (lost.test(match)) return match.replace(lost, ' v ');
  return match.replace(LOST_AT, ' @ ');
}

/** Player markets name the player again: "Dalton Kincaid - Receiving Yds". */
function marketFrom(text, selection) {
  const parts = text.split(DASH);
  const chosen = wordsOf(selection);
  // Sharing a surname is enough, because a letter can be misread in one of the two.
  const isName = (part) => selection.toLowerCase().startsWith(part.toLowerCase()) || chosen.includes(wordsOf(part).at(-1));
  return parts.length > 1 ? parts.filter((part, i) => i > 0 || !isName(part)).join(' - ') : text;
}

// ---- Sky Bet once a bet is placed ----

function readSkyBetSlip(sorted) {
  const headLine = sorted.find((l) => HEADER.test(l.text));
  const head = headLine && HEADER.exec(headLine.text);
  const stakeLabel = sorted.find((l) => startsWith(l, 'Stake'));
  const start = Math.max(headLine?.bottom ?? 0, stakeLabel?.bottom ?? 0);
  const end = sorted.find((l) => l.top > start && l !== headLine && FOOTER.test(l.text))?.top ?? Infinity;
  const body = sorted.filter((l) => l.top >= start && middle(l) < end);

  const stake = amountFor(sorted, 'Stake');
  const rows = legRows(body, stakeLabel);
  if (!rows.length) return null;
  const legs = rows.map((row, i) => readLeg(row, body.filter((l) => l.top >= row.top && l.top < (rows[i + 1]?.top ?? Infinity))));
  const returns = amountFor(sorted, 'Potential Returns');
  const cashedOut = sorted.some((l) => l.top <= start && is(l, 'Cashed out'));
  const foldLine = sorted.find((l) => FOLD.test(l.text));
  return {
    legs,
    expectedLegs: head ? { single: 1, double: 2, treble: 3 }[head[1].toLowerCase()] : foldLine ? Number(FOLD.exec(foldLine.text)[1]) : null,
    totalOdds: (head && price(head[2])) ?? totalUnderOdds(sorted) ?? priceFrom(returns, stake),
    stakePence: stake || null,
    placed: placedOn(sorted),
    cashOutPence: cashedOut ? amountFor(sorted, 'Returns') : null,
    bookmaker: null,
  };
}

/** Where each leg starts: its selection on the left and its price on the same row to the right. */
function legRows(body, moneyRow) {
  return body.flatMap((line) => {
    if (FIXTURE.test(line.text) || NOT_A_LEG.test(line.text)) return [];
    const match = LEG_PRICE.exec(line.text);
    const odds = match && price(match[2]);
    if (!odds) return [];
    // The amounts under Stake and Returns look like prices too.
    if (moneyRow && line.top < moneyRow.bottom + height(moneyRow) * 3 && !line.text.includes('@')) return [];
    const ownText = match[1].trim();
    const selection = letters(ownText) >= 3 ? { ...line, text: ownText } : selectionBeside(line, body);
    return selection ? [{ top: Math.min(selection.top, line.top), selection, odds }] : [];
  });
}

/** The selection is level with the price, or a little above it when the price is centred on the whole leg. */
function selectionBeside(priceLine, body) {
  const left = body.filter((l) => l.right <= priceLine.left && hasLetter(l.text) && !NOISE.test(l.text) && !NOT_A_LEG.test(l.text));
  const level = left.filter((l) => sameRow(l, priceLine)).sort(byTop)[0] ?? null;
  if (level && !FIXTURE.test(level.text) && !MARKET_WORDS.test(level.text)) return level;
  const above = left.filter((l) => middle(l) < (level ?? priceLine).top && middle(priceLine) - middle(l) < height(priceLine) * 3)
    .reduce((lowest, l) => (!lowest || l.top > lowest.top ? l : lowest), null);
  return above && !FIXTURE.test(above.text) ? above : level;
}

function totalUnderOdds(lines) {
  const label = lines.find((l) => is(l, 'Odds'));
  if (!label) return null;
  return firstOf(lines.filter((l) => l.top >= middle(label) && l.top < label.bottom + height(label) * 2 && l.left < label.right && l.right > label.left), (l) => price(l.text));
}

function readLeg(row, lines) {
  const result = firstOf(lines, (l) => resultCalled(l.text));
  const words = lines.filter((l) => l.top > middle(row.selection) && hasLetter(l.text) && !SCORE_OR_CLOCK.test(l.text) && !NOISE.test(l.text) &&
    !resultCalled(l.text) && !LEG_PRICE.test(l.text)).flatMap(splitMarketFromMatch);
  // Below the selection come the market and then the match, even if the "@" or "v" between the teams was misread.
  let fixtureAt = words.findIndex((l) => FIXTURE.test(l.text));
  if (fixtureAt < 0 && words.length > 1) fixtureAt = words.length - 1;
  const event = fixtureAt < 0 ? '' : wrapped(words.slice(fixtureAt));
  const above = fixtureAt < 0 ? words : words.slice(0, fixtureAt);
  // A long selection can wrap before the market, and the competition's name can follow it.
  let marketAt = above.findIndex((l) => MARKET_WORDS.test(l.text));
  if (marketAt < 0) marketAt = above.length - 1;
  const selection = [row.selection, ...above.slice(0, Math.max(marketAt, 0))].map((l) => l.text).join(' ');
  const market = marketFrom(above[marketAt]?.text ?? '', selection);
  const everything = [...words.map((l) => l.text), selection].join(' ');
  return { selection, market, event, odds: row.odds, result: result ?? 'PENDING', sport: guessSport(event, market, everything) };
}

/** Unplaced slips put both on one line: "Full Time Result - Stranraer v Annan". */
function splitMarketFromMatch(line) {
  const at = line.text.indexOf(' - ');
  if (at < 0) return [line];
  const [market, match] = [line.text.slice(0, at), line.text.slice(at + 3)];
  return FIXTURE.test(match) && !FIXTURE.test(market) ? [{ ...line, text: market }, { ...line, text: match }] : [line];
}

/** The first line and any that follow straight on from it. */
function wrapped(lines) {
  const kept = [lines[0]];
  for (const next of lines.slice(1)) {
    const last = kept.at(-1);
    if (next.top - last.bottom > height(last) || next.left > kept[0].right) break;
    kept.push(next);
  }
  return kept.map((l) => l.text).join(' ');
}

/** The price for the whole bet, worked out from the money. */
const priceFrom = (returns, stake) => (stake && returns > stake ? parseOdds((returns / stake).toFixed(2)) : null);

function amountFor(lines, label) {
  const at = lines.find((l) => startsWith(l, label));
  if (!at) return null;
  const amount = (l) => { const found = MONEY.exec(l.text); return found && parseMoney(found[1]); };
  // Usually underneath and lined up with the label, but some layouts put it alongside.
  return amount(at) ?? firstOf(lines.filter((l) =>
    l.top >= middle(at) && l.top < at.bottom + height(at) * 3 && l.left < at.right + height(at) && l.right > at.left - height(at)), amount);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function placedOn(lines) {
  const label = lines.find((l) => startsWith(l, 'Placed'));
  if (!label) return null;
  return firstOf(lines.filter((l) => sameRow(l, label)), (l) => {
    const found = DATE.exec(l.text);
    const month = found ? MONTHS.indexOf(found[2].slice(0, 3).toLowerCase()) + 1 : 0;
    const date = month && `${found[3]}-${String(month).padStart(2, '0')}-${found[1].padStart(2, '0')}`;
    return isDate(date) ? date : null;
  });
}

const NFL_TEAMS = new Set(('49ers Bears Bengals Bills Broncos Browns Buccaneers Cardinals Chargers Chiefs Colts Commanders Cowboys Dolphins Eagles Falcons ' +
  'Giants Jaguars Jets Lions Packers Panthers Patriots Raiders Rams Ravens Saints Seahawks Steelers Texans Titans Vikings').split(' '));
const NBA_TEAMS = new Set(('76ers Blazers Bucks Bulls Cavaliers Celtics Clippers Grizzlies Hawks Heat Hornets Jazz Kings Knicks Lakers Magic Mavericks Nets ' +
  'Nuggets Pacers Pelicans Pistons Raptors Rockets Spurs Suns Thunder Timberwolves Warriors Wizards').split(' '));
const COMPETITIONS = [
  ['Darts', /\b(PDC|darts|matchplay|180s?|checkout)\b/i],
  ['NFL', /\bNFL\b/],
  ['NBA', /\bNBA\b/],
  ['Tennis', /\b(ATP|WTA|tennis|wimbledon|roland garros|(french|us|australian) open|set betting)\b/i],
  // Sky Bet says "Full Time Result" for football, and "Match Result" for darts and the NFL.
  ['Football', /\b(full time result|asian handicap|stoppage time|both teams|both halves|double chance|draw no bet|goals?|goalscorer|goalkeeper|fouls committed|to be booked|corners|premier league|championship|league (one|two)|FA cup|la liga|serie a|bundesliga|ligue 1)\b/i],
];

/** Null rather than a guess when nothing on the slip says. */
function guessSport(event, market, everything) {
  const match = FIXTURE.exec(event);
  const sides = match ? [event.slice(0, match.index), event.slice(match.index + match[0].length)].map((s) => s.trim().split(' ').at(-1)) : [];
  // Both sides must match, because football has its own Rangers, Kings and Spurs.
  if (sides.length === 2 && sides.every((s) => NFL_TEAMS.has(s))) return 'NFL';
  if (sides.length === 2 && sides.every((s) => NBA_TEAMS.has(s))) return 'NBA';
  return COMPETITIONS.find(([, words]) => words.test(market) || words.test(everything))?.[0] ?? null;
}

// ---- Sky Bet BuildABet: one price for the whole bet, and none for its legs ----

/** Between the market and the match. A dash inside a name, as in Smith-Njigba, has no space on either side. */
const DASH = /\s+[-–—]\s*|\s*[-–—]\s+/;
const dashes = (text) => [...text.matchAll(new RegExp(DASH, 'g'))];
/** An "@" that was read as some other single character. */
const LOST_AT = /\s\S\s(?=[A-Z0-9])/;

const wordsOf = (text) => text.split(' ').map((w) => w.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()).filter((w) => w.length > 1);
const sameList = (a, b) => a.length === b.length && a.every((w, i) => w === b[i]);
const sameWords = (a, b) => wordsOf(a).length > 1 && sameList(wordsOf(a), wordsOf(b));

/**
 * Each match has a heading, and under it every leg is a selection and then "Market - Match". Player markets name the
 * player again: "Dalton Kincaid - Receiving Yds - Buffalo Bills @ Denver Broncos". Null when nothing fits that.
 */
function readOnePriceSlip(lines) {
  const headings = lines.filter((l) => !DASH.test(l.text));
  const legs = [];
  let above = [];
  for (let i = 0; i < lines.length;) {
    const { text } = lines[i++];
    const cut = dashes(text).at(-1);
    const match = cut ? text.slice(cut.index + cut[0].length) : '';
    // The match is known from its heading, however its "@" was read. A long line can carry on underneath.
    let heading = headings.find((l) => sameWords(l.text, match));
    if (!heading && wordsOf(match).length) {
      heading = headings.find((l) => sameWords(l.text, `${match} ${lines[i]?.text ?? ''}`));
      if (heading) i++;
    }
    if (!cut || (!heading && !FIXTURE.test(match))) {
      if (isHeading(text, lines)) above = [];
      else if (letters(text) >= 3 && !NOISE.test(text) && !resultCalled(text)) above.push(text);
      continue;
    }
    const selection = above.join(' ');
    above = [];
    if (!selection) continue;
    const market = marketFrom(text.slice(0, cut.index), selection);
    const event = heading?.text ?? match;
    legs.push({ selection, market, event: FIXTURE.test(event) ? event : event.replace(LOST_AT, ' @ ') });
  }
  if (!legs.length) return null;

  const stake = amountFor(lines, 'Stake') || null;
  const returns = amountFor(lines, 'Potential Returns') ?? amountFor(lines, 'Returns');
  return {
    legs: legs.map((l) => ({ ...l, odds: null, result: 'PENDING', sport: guessSport(l.event, l.market, `${l.market} ${l.selection}`) })),
    expectedLegs: Math.max(legs.length, firstOf(lines, (l) => foldSize(l.text)) ?? 0),
    // Worked out from the money when the word "Odds" was misread, so its price can't be found.
    totalOdds: totalUnderOdds(lines) ?? priceFrom(returns, stake),
    stakePence: stake, placed: placedOn(lines), cashOutPence: null, bookmaker: null,
  };
}

/** The match names a heading when some leg under it ends with the same words. */
function isHeading(text, lines) {
  const own = wordsOf(text);
  return FIXTURE.test(text) || foldSize(text) !== null ||
    (own.length > 1 && lines.some((l) => l.text !== text && DASH.test(l.text) && sameList(wordsOf(l.text).slice(-own.length), own)));
}

function foldSize(text) {
  const named = ['single', 'double', 'treble'].indexOf(text.toLowerCase()) + 1;
  return named || (FOLD.test(text) ? Number(FOLD.exec(text)[1]) : null);
}

// ---- Dabble ----

/** Only on Dabble's screens: its betslip, and what it shows after a boost. */
const DABBLE = whole(/Potential Payout|Clear Bets|Rocket|Your Odds|The max odds available.*/i);
const YOUR_ODDS = whole(/Your Odds/i);
const DABBLE_HEADER = /^(single|double|treble|\d{1,2}[ -]?folds?)\b/i;
/** "@ 1.89", even with its dot missed or the boost's rocket read as a "4" after it. */
const DABBLE_PRICE = whole(/[^\p{L}\d£]{0,2}\s*(\d{1,3})[.,:]?\s?(\d{2})(?!\d)(?:\D.*)?/u);
/** "Trae Young @ 1.31" read as one line. */
const PRICE_ON_ROW = /^(.*\p{L}{2}.*?)\s*@\s*(\d{1,3}[.,]\d{2})(?!\d).*$/u;
const KICK_OFF = whole(/(today|tomorrow|mon|tue|wed|thu|fri|sat|sun)\b.{0,12}\d{1,2}[:.]\d{2}.*/i);

export const isDabble = (lines) => lines.some((l) => DABBLE.test(l.text));

/**
 * Each leg is its selection with the price level with it, then "Market - Match" underneath, over as many lines as it needs.
 * After a boost that says "Market - Competition - Match", and the old prices are crossed out below the new ones. Legs are
 * told apart by the gaps between them. Singles can be showing above the multiple.
 */
function readDabbleSlip(sorted) {
  if (!isDabble(sorted)) return null;
  const yourOdds = sorted.find((l) => YOUR_ODDS.test(l.text));
  const header = sorted.find((l) => DABBLE_HEADER.test(l.text));
  const start = header ? header.top : yourOdds?.bottom ?? 0;
  const prices = [];
  const words = [];
  for (const line of sorted.filter((l) => l.top >= start)) {
    const [, text, odds] = PRICE_ON_ROW.exec(line.text) ?? [];
    const [, pounds, pence] = DABBLE_PRICE.exec(line.text) ?? [];
    if (odds) prices.push({ ...line, odds: price(odds) });
    else if (pounds) prices.push({ ...line, odds: price(`${pounds}.${pence}`) });
    if (line !== header && !pounds && hasLetter(line.text) && !KICK_OFF.test(line.text)) words.push(text ? { ...line, text } : line);
  }
  const groups = legsByGap(words);
  const legs = groups.flatMap((rows) => {
    const [selection, ...below] = rows;
    const detail = below.map((l) => l.text).join(' ');
    const beside = prices.filter((l) => l.odds && Math.abs(middle(l) - middle(selection)) < Math.abs(middle(l) - middle(below[0]))
      && Math.abs(middle(l) - middle(selection)) < height(selection) * 1.5).sort(byTop)[0];
    if (!FIXTURE.test(detail) && !beside) return [];
    const parts = detail.replace(/^[-–—]\s*/, '').split(DASH);
    const [match] = parts.splice(-1);
    const isBare = !parts.length && !FIXTURE.test(match);
    const market = marketFrom((yourOdds && parts.length > 1 ? parts.slice(0, -1) : isBare ? [match] : parts).join(' - '), selection.text);
    const event = isBare ? '' : withVersus(match);
    return [{ selection: selection.text, market, event, odds: beside?.odds ?? null, result: 'PENDING', sport: guessSport(event, market, `${detail} ${selection.text}`) }];
  });
  if (!legs.length) return null;

  const under = yourOdds && prices.concat(sorted.flatMap((l) => {
    const [, pounds, pence] = DABBLE_PRICE.exec(l.text) ?? [];
    return pounds ? [{ ...l, odds: price(`${pounds}.${pence}`) }] : [];
  })).find((l) => l.top >= middle(yourOdds) && l.top < yourOdds.bottom + height(yourOdds) * 3 && l.left < yourOdds.right && l.right > yourOdds.left);
  const beside = header && prices.find((l) => l.odds && l.top < (groups[0]?.[0].top ?? Infinity) - height(header) / 2);
  return {
    legs, expectedLegs: Math.max(legs.length, header ? foldSize(DABBLE_HEADER.exec(header.text)[0]) ?? 0 : 0), totalOdds: under?.odds ?? beside?.odds ?? null,
    stakePence: amountFor(sorted, 'Total Stake') || null, placed: null, cashOutPence: null, bookmaker: 'Dabble',
  };
}

/** The lines of each leg. Inside a leg they are close together, and the gap to the next leg is more than twice as big. */
function legsByGap(words) {
  // Every leg's text starts at the same place, and the team shirts to its left can be read as letters.
  const lefts = words.filter((l) => letters(l.text) >= 3).map((l) => l.left);
  const near = (left, l) => Math.abs(l.left - left) < height(l);
  const column = lefts.reduce((best, left) => {
    const count = words.filter((l) => near(left, l)).length;
    return !best || count > best.count ? { left, count } : best;
  }, null)?.left;
  if (column === undefined) return [];
  const rows = words.filter((l) => l.left < column + height(l) * 2 && l.right > column + height(l)).map((l) => (near(column, l) || l.left > column ? l
    : { ...l, text: l.text.replace(/^(?:\S{1,4}\s+)+?(?=\p{Lu}\p{L}{2})/u, '') }));
  const gaps = rows.slice(1).map((l, i) => middle(l) - middle(rows[i])).filter((gap) => gap > 0);
  const closest = Math.min(...gaps);
  const groups = [];
  rows.forEach((l, i) => (i > 0 && middle(l) - middle(rows[i - 1]) < closest * 2 ? groups.at(-1).push(l) : groups.push([l])));
  return groups.filter((g) => g.length > 1);
}

/**
 * Several screenshots of one Dabble bet, such as its betslip and then its boost. Each shows the whole bet, so there's nothing
 * to join: the boost has the price, and the betslip has the stake. Null when they aren't that.
 */
export function readDabbleScreens(screens) {
  const slips = screens.length > 1 ? screens.map(readSlip) : [];
  const namesIn = (slip) => slip.legs.map((l) => l.selection.toLowerCase()).sort().join('|');
  if (!slips.length || slips.some((s) => s?.bookmaker !== 'Dabble' || namesIn(s) !== namesIn(slips[0]))) return null;
  // A boost only ever raises the price.
  const at = slips.reduce((best, s, i) => (s.totalOdds && (!slips[best].totalOdds || decimalOf(s.totalOdds) > decimalOf(slips[best].totalOdds)) ? i : best), 0);
  return { at, slip: { ...slips[at], stakePence: firstOf(slips, (s) => s.stakePence) } };
}

// ---- Midnite ----

const TO_RETURN = whole(/To\s?Returns?/i);
const TOTAL_ODDS = /^Total\s?Odds\b/i;
const TOTAL_STAKE = /^Total\s?Stake\b/i;
/** Under the legs of a placed bet. */
const LEGS_BUTTON = whole(/(Hide|Show)\s?Legs\b.*/i);
/** "Double 2.01", perhaps with Midnite's logo read as a letter before it. */
const MIDNITE_HEADER = whole(/(?:\S{1,2}\s+)?(single|double|treble|\d{1,2}[ -]?folds?)(?:\s+(\d{1,4}[.,]\d{2}))?/i);
/** "Fulham 4+ 1.61", as the selection and its price are written together. */
const PRICE_AFTER = /^(.*\p{L}{2}.*?)\s+(\d{1,3}[.,]\d{2}|\d{1,3}\/\d{1,3}|evens)$/iu;
const PRICE_ALONE = whole(/\d{1,3}[.,]\d{2}|\d{1,3}\/\d{1,3}|evens/i);
/** When the bet was placed: "1 Jan 27, 16:06". */
const PLACED_AT = /\b(\d{1,2})\s?([A-Za-z]{3})[a-z]*\s?(\d{2}),?\s+\d{1,2}[:.]\d{2}/;
/** Between the two teams of a match that hasn't started. */
const STARTS = /\b\d{1,2}:\d{2}\b|^(today|tomorrow|mon|tue|wed|thu|fri|sat|sun)/i;
const CLUBS = {
  ARS: 'Arsenal', AVL: 'Aston Villa', BHA: 'Brighton', BOU: 'Bournemouth', BRE: 'Brentford', BUR: 'Burnley', CHE: 'Chelsea', COV: 'Coventry',
  CRY: 'Crystal Palace', EVE: 'Everton', FUL: 'Fulham', HUL: 'Hull', IPS: 'Ipswich', LEE: 'Leeds', LEI: 'Leicester', LIV: 'Liverpool',
  MCI: 'Manchester City', MUN: 'Manchester United', NEW: 'Newcastle', NFO: 'Nottingham Forest', SOU: 'Southampton', SUN: 'Sunderland',
  TOT: 'Tottenham', WHU: 'West Ham', WOL: 'Wolves',
};

/** Reads a Midnite bet, from its bet slip or once it's placed. */
function readMidniteSlip(sorted) {
  const toReturn = sorted.find((l) => TO_RETURN.test(l.text));
  if (toReturn && sorted.some((l) => TOTAL_ODDS.test(l.text))) return readMidniteBetslip(sorted);
  const head = sorted.find((l) => MIDNITE_HEADER.test(l.text) && (!toReturn || l.top < toReturn.top));
  return sorted.some((l) => LEGS_BUTTON.test(l.text)) || (toReturn && head && headerPrice(head, sorted)) ? readPlacedMidnite(sorted, head, toReturn) : null;
}

/** Its legs are laid out like Sky Bet's, with a dot between the market and the match. The totals are on rows of their own. */
function readMidniteBetslip(sorted) {
  const slip = readBetslip(sorted.map((l) => ({ ...l, text: l.text.replace(/\s*[·•∙⋅]\s*|\s\.\s/g, ' - ') })));
  const across = (label, of) => {
    const at = sorted.find((l) => label.test(l.text));
    return at && firstOf([at, ...sorted.filter((l) => l.left >= at.right && sameRow(l, at))], of);
  };
  return slip && {
    ...slip, bookmaker: 'Midnite',
    totalOdds: across(TOTAL_ODDS, (l) => price(l.text.replace(TOTAL_ODDS, '').trim())) ?? null,
    stakePence: across(TOTAL_STAKE, (l) => { const found = MONEY.exec(l.text); return found && parseMoney(found[1]); }) || null,
  };
}

const headerPrice = (head, sorted) => {
  const own = MIDNITE_HEADER.exec(head.text)[2];
  return own ? price(own) : firstOf(sorted.filter((l) => l.left >= head.right && sameRow(l, head) && PRICE_ALONE.test(l.text)), (l) => price(l.text));
};

/**
 * Each leg is its selection and price together, then the market underneath, then a box with the match, which has only a short
 * code for each team: "BRE 15:00 Tomorrow CRY".
 */
function readPlacedMidnite(sorted, head, toReturn) {
  const start = Math.max(head?.bottom ?? 0, toReturn?.bottom ?? 0);
  const end = sorted.find((l) => l.top > start && (LEGS_BUTTON.test(l.text) || PLACED_AT.test(l.text)))?.top ?? Infinity;
  const body = sorted.filter((l) => l.top >= start && middle(l) < end && !l.text.includes('£'));
  const rows = body.flatMap((line) => {
    const [, text, odds] = PRICE_AFTER.exec(line.text) ?? [];
    if (odds && price(odds)) return [{ ...line, text, odds: price(odds) }];
    if (!PRICE_ALONE.test(line.text) || !price(line.text)) return [];
    const beside = body.filter((l) => l.right <= line.left && sameRow(l, line) && letters(l.text) >= 3).at(-1);
    return beside ? [{ ...beside, odds: price(line.text) }] : [];
  });
  if (!rows.length) return null;
  const legs = rows.map((row, i) => {
    const selection = row.text.replace(/(\p{L})(\d+\+)/gu, '$1 $2');
    const below = body.filter((l) => middle(l) > row.bottom && middle(l) < (rows[i + 1]?.top ?? Infinity) && l.left > row.left - height(row));
    const words = below.filter((l) => l.left < row.left + height(l) && letters(l.text) >= 3);
    const market = words.map((l) => l.text).join(' ');
    const event = matchFromCodes(below.filter((l) => !words.includes(l)), selection);
    return { selection, market, event, odds: row.odds, result: 'PENDING', sport: guessSport(event, market, `${market} ${selection}`) };
  });
  return {
    legs, expectedLegs: Math.max(legs.length, head ? foldSize(MIDNITE_HEADER.exec(head.text)[1]) ?? 0 : 0), totalOdds: (head && headerPrice(head, sorted)) ?? null,
    stakePence: amountFor(sorted, 'Stake') || null, placed: firstOf(sorted, (l) => midniteDate(l.text)), cashOutPence: null, bookmaker: 'Midnite',
  };
}

function midniteDate(text) {
  const [, day, month, year] = PLACED_AT.exec(text) ?? [];
  const number = day && MONTHS.indexOf(month.toLowerCase()) + 1;
  const date = number && `20${year}-${String(number).padStart(2, '0')}-${day.padStart(2, '0')}`;
  return date && isDate(date) ? date : null;
}

/**
 * The match, from the codes either side of its kick-off time. Different clubs abroad share some codes, so they are only
 * turned into names when the selection is one of the two. That also stands in for a code that the reader missed.
 */
function matchFromCodes(lines, selection) {
  const codes = lines.flatMap((l) => [...l.text.matchAll(/\b[A-Z]{3}\b/g)].map((m) => ({ code: m[0], at: l.left + (l.right - l.left) * (m.index + 1.5) / l.text.length })))
    .sort((a, b) => a.at - b.at);
  const time = lines.find((l) => STARTS.test(l.text) && !/\b[A-Z]{3}\b/.test(l.text));
  const centre = time ? (time.left + time.right) / 2 : codes.length === 2 ? (codes[0].at + codes[1].at) / 2 : null;
  if (centre === null) return '';
  const chosen = Object.keys(CLUBS).find((code) => selection.toLowerCase().startsWith(CLUBS[code].toLowerCase()));
  const sides = [codes.findLast((c) => c.at < centre)?.code, codes.find((c) => c.at > centre)?.code];
  const missing = sides.findIndex((code) => !code);
  if (missing >= 0 && chosen && CLUBS[sides[1 - missing]] && sides[1 - missing] !== chosen) sides[missing] = chosen;
  if (!sides[0] || !sides[1]) return '';
  return (sides.includes(chosen) && sides.every((code) => CLUBS[code]) ? sides.map((code) => CLUBS[code]) : sides).join(' v ');
}

// ---- bet365 ----

/** The heading of a bet365 bet: "£5.00 Trebles" or "£25.00 Bet Builder +". Text readers often lose the pound sign. */
const HEADING_365 = whole(/\D{0,2}(\d[\d,]*\.\d{2})\s*(Singles?|Doubles?|Trebles?|(\d{1,2})[ -]?Folds?|Bet ?Builder ?\+?)/i);
const PRICED = whole(/(.*[A-Za-z].*?)\s+(\d{1,3}\.\d{2,3}|\d{1,3}\/\d{1,3})/);
/** "BET BUILDER 16/1", which is in slanted capitals, so a letter or the price can be misread. */
const BUILDER_365 = /^(?:\S{1,2}\s+)?B[A-Z]{2}\s?BU[A-Z]{3,6}(?:\s+(\S+))?$/;
const BADGE_365 = /^(SU\w ON\b.*|EARLY P.*|.*\bWINNINGS BOOST)$/;
const BESIDES_TEAMS = whole(/\d*['’]?\s*\+?\s*Stoppage Time|Lead by|Share|.*Re-?use Selections?|Edit Bet|Cash ?Out.*|Bet ?Builder|.*Early Payout.*/i);

/**
 * Reads a bet on a "My Bets" screen. A leg is its selection and price on one row, then the market, then the two teams on
 * rows of their own. A Bet Builder has "BET BUILDER 16/1" instead, then each selection with its market underneath, then the
 * teams. No date is shown, and results are only coloured ticks, which come in as each line's `tick`.
 *
 * The screen is often scrolled, so either end of a bet can be missing, and part of another can be showing.
 */
function readBet365Slip(lines) {
  const menu = lines.find((l) => is(l, 'All Sports'));
  const shown = joinRows(lines.filter((l) => !BADGE_365.test(l.text) && (!menu || l.top < menu.top - height(menu) * 3.5)));
  const heads = shown.filter((l) => HEADING_365.test(l.text));
  if (!heads.length && !shown.some((l) => BUILDER_365.test(l.text)) && !(menu && lines.some((l) => is(l, 'My Bets')))) return null;
  const bets = [null, ...heads].map((head, i) => {
    const rows = shown.filter((l) => l !== head && l.top >= (head ? middle(head) : 0) && l.top < (heads[i]?.top ?? Infinity));
    const foot = rows.find((l) => startsWith(l, 'Stake'));
    return { head, rows, foot, sections: sectionsOf(rows.filter((l) => !foot || middle(l) < foot.top)) };
  }).filter((bet) => bet.sections.length);
  const whole365 = bets.find((bet) => bet.head && bet.foot) ?? bets.reduce((most, bet) => (!most || bet.sections.length > most.sections.length ? bet : most), null);
  return whole365 && betFrom(whole365, lines);
}

/** The bet's legs and Bet Builders, each with the rows under it. Anything above the first one has lost its own top. */
function sectionsOf(rows) {
  const starts = rows.filter((l) => BUILDER_365.test(l.text) || PRICED.test(l.text));
  const sections = starts.map((start, i) => {
    const builder = BUILDER_365.exec(start.text);
    const below = rows.filter((l) => l.top > middle(start) && l.top < (starts[i + 1]?.top ?? Infinity));
    // Scores, running totals and dates are over on the right.
    const words = below.filter((l) => l.left < start.left + height(start) * 4 && letters(l.text) >= 3 && !BESIDES_TEAMS.test(l.text) && !resultCalled(l.text))
      .map((l) => ({ ...l, text: withoutIcon(l.text) }));
    const isVoid = below.some((l) => is(l, 'Void'));
    const sportIn = (event, market) => guessSport(event, market, [start, ...below].map((l) => l.text).join(' '));
    if (!builder) {
      const [, selection, odds] = PRICED.exec(start.text);
      const [market, ...teams] = words.map((l) => l.text);
      const event = matchFrom(teams.slice(-2));
      return { odds: parseOdds(odds), event, sport: sportIn(event, market ?? ''), result: isVoid ? 'VOID' : start.tick, picks: [{ selection: withoutIcon(selection.trim()), market: market ?? '' }] };
    }
    // A selection and its market are closer together than anything else is.
    const gaps = words.slice(1).map((l, j) => middle(l) - middle(words[j]));
    const groups = [];
    words.forEach((l, j) => (j > 0 && gaps[j - 1] < Math.min(...gaps) * 1.25 ? groups.at(-1).push(l) : groups.push([l])));
    const last = groups.findLastIndex((g) => g.length > 1);
    const event = matchFrom(groups.slice(last + 1, last + 3).map(([l]) => l.text));
    const picks = groups.slice(0, last + 1).map((g) => ({
      selection: (g.length > 1 ? g.slice(0, -1) : g).map((l) => l.text).join(' '), market: g.length > 1 ? g.at(-1).text : '', result: g[0].tick,
    }));
    return { isBuilder: true, odds: /[/.]/.test(builder[1] ?? '') ? parseOdds(builder[1]) : null, event, sport: sportIn(event, ''), result: isVoid ? 'VOID' : start.tick, picks };
  }).filter((s) => s.picks.length);
  const isCut = starts.length > 0 && rows.some((l) => l.top < starts[0].top && Math.abs(l.left - starts[0].left) < height(l) && letters(l.text) >= 3 && !BESIDES_TEAMS.test(l.text));
  return Object.assign(sections, { isCut });
}

function betFrom({ head, rows, foot, sections }, lines) {
  const [, headStake, kind = '', folds] = (head && HEADING_365.exec(head.text)) ?? [];
  const stake = (headStake ? parseMoney(headStake) : foot && amountFor(rows.filter((l) => l.top >= foot.top), 'Stake')) || null;
  const returns = foot && returnsBeside(foot, rows);
  const product = sections.reduce((total, s) => total * (s.odds ? decimalOf(s.odds) : 1), 1);
  const isPriced = sections.every((s) => s.odds);
  const boost = firstOf(lines, (l) => /(\d{1,3})% WINNINGS BOOST/i.exec(l.text)?.[1]);
  const isOneBuilder = sections.length === 1 && sections[0].isBuilder && !folds;
  // Something floats over the returns on an iPhone. A boost adds to the winnings and not to the stake.
  const paid = priceFrom(returns, stake) ?? (boost && isPriced && foot ? parseOdds(((product - 1) * (1 + boost / 100) + 1).toFixed(2)) : null);
  /** It pays more than the prices that can be seen, so there is a boost or a leg is missing. Money is rounded, so a little more is nothing. */
  const paysMore = paid !== null && isPriced && decimalOf(paid) > product * 1.01;
  const counted = folds ? Number(folds) : ['s', 'd', 't'].indexOf(kind[0]?.toLowerCase()) + 1;
  // Without a number of legs or the end of the bet, there's no telling whether there are more. One Bet Builder ends with its teams.
  const isEndSeen = foot || (stake && isOneBuilder && sections[0].event);
  const isPartial = counted ? sections.length < counted : sections.isCut || !isEndSeen || (paysMore && !boost);
  const won = head && lines.some((l) => is(l, 'Won') && l.bottom > head.top - height(head) * 2 && l.top < head.bottom);
  const of = (result) => (result === 'VOID' ? result : won ? 'WON' : result ?? 'PENDING');

  const [only] = sections;
  const isWholeBet = isOneBuilder && !sections.isCut && !(paysMore && !boost);
  const legs = isWholeBet
    // The whole bet is one Bet Builder, so its selections are the legs and only the bet has a price.
    ? only.picks.map(({ selection, market, result }) => ({ selection, market, event: only.event, odds: null, result: of(only.result === 'VOID' ? 'VOID' : result), sport: only.sport }))
    // A Bet Builder that is part of a bigger bet has one price, so it is one leg.
    : sections.map((s) => ({
      selection: s.picks.map((p) => p.selection).join(' + '), market: s.isBuilder ? 'Bet Builder' : s.picks[0].market, event: s.event, odds: s.odds,
      result: of(s.result ?? (s.picks.some((p) => p.result === 'LOST') ? 'LOST' : s.isBuilder && s.picks.every((p) => p.result === 'WON') ? 'WON' : null)), sport: s.sport,
    }));
  return {
    legs, expectedLegs: counted || legs.length + (!isWholeBet && isPartial ? 1 : 0),
    totalOdds: isWholeBet && !paysMore && only.odds ? only.odds : paid,
    stakePence: stake, placed: null, cashOutPence: null, bookmaker: 'bet365', isPartial,
  };
}

/** What it pays, which is over on the right from the stake, even if "To Return" was misread. */
function returnsBeside(foot, rows) {
  const amount = rows.find((l) => l.top >= middle(foot) && l.top < foot.bottom + height(foot) * 3 && l.left > foot.right + height(foot) * 5 && MONEY.test(l.text));
  return amount ? parseMoney(MONEY.exec(amount.text)[1]) : null;
}

/** Ticks, dots and team shirts can be read as a symbol, a number, a stray small letter or an O. */
export const withoutIcon = (text) => text.replace(/^(?:[^\p{L}\s]{1,3}|\p{Ll}|O)\s+(?=\p{Lu})/u, '');
function matchFrom(rows) {
  const teams = rows.map((t) => t.replace(/^\d+%?\s+(?=\p{L}{3})/u, '')).map((t) => t.charAt(0).toUpperCase() + t.slice(1));
  return teams.find((t) => FIXTURE.test(t)) ?? (teams.length === 2 ? teams.join(' v ') : '');
}

/** Joins text on the same row that sits close together, because a selection and its price can be read separately. */
export function joinRows(lines) {
  const joined = [];
  // Ticks and team shirts can be read as a stray letter or two.
  for (const line of lines.filter((l) => /\d/.test(l.text) || letters(l.text) > 2).sort((a, b) => a.left - b.left)) {
    const at = joined.findIndex((l) => Math.abs(middle(l) - middle(line)) < Math.trunc(Math.min(height(l), height(line)) / 2) && line.left - l.right >= -5 && line.left - l.right <= height(line) * 2);
    if (at < 0) joined.push(line);
    else {
      const before = joined[at];
      joined[at] = { ...before, text: `${before.text} ${line.text}`, left: before.left, top: Math.min(before.top, line.top), right: line.right, bottom: Math.max(before.bottom, line.bottom) };
    }
  }
  return joined.sort(byTop);
}

// ---- Tidying what the web app's text reader (Tesseract) gives ----

const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const area = (l) => (l.right - l.left) * (l.bottom - l.top);

/** `lines` is [[{text, left, top, right, bottom, confidence}]], a list of words for each line. */
export function tidyLines(lines) {
  return lines.flatMap((words) => {
    // Badges and team shirts are read as stray symbols or a letter or two that the reader isn't sure about.
    const isIcon = (w) => !/[\p{L}\p{N}@£]/u.test(w.text) || (w.confidence < 70 && w.text.length <= 2 && !/\d/.test(w.text));
    const kept = [...words];
    while (kept.length && isIcon(kept[0])) kept.shift();
    // A dash at the end of a line is between a market and the match that carries on underneath.
    while (kept.length && isIcon(kept.at(-1)) && !(kept.length > 1 && kept.at(-1).text === '-' && kept.at(-1).confidence >= 70)) kept.pop();
    const confidence = kept.reduce((total, w) => total + w.confidence, 0) / kept.length;
    if (!kept.length || confidence < 45) return [];
    const text = kept.map((w) => w.text).join(' ')
      .replace(/^[^\p{L}\p{N}@£+(-]+/u, '')
      .replace(/^@\s?(\d{1,2})(\d{2})$/, '@ $1.$2') // "@1.73" with its dot missed.
      .replace(/\b(Over|Under)(\d)/, '$1 $2');
    return [{
      text, confidence, left: kept[0].left, right: kept.at(-1).right, top: Math.min(...kept.map((w) => w.top)), bottom: Math.max(...kept.map((w) => w.bottom)),
    }];
  });
}

/** Adds what only the second look found, such as white text on a coloured heading. It sees more that isn't there, too. */
export const addMissed = (first, second) => [...first, ...second.filter((l) => l.confidence >= 70 && !first.some((f) => overlap(f, l) > 0.3 * Math.min(area(f), area(l))))];

/** Dabble's boosted prices are purple on grey, so a look at only the brightest text sees them best. They replace what was there. */
export const withBright = (lines, bright) => {
  const prices = bright.filter((l) => DABBLE_PRICE.test(l.text));
  return [...lines.filter((l) => !prices.some((p) => overlap(p, l) > 0.3 * Math.min(area(p), area(l)))), ...prices];
};

/** Leg prices on a placed Sky Bet slip, which have a "Won" or "Lost" badge right underneath. */
export const pricesWithBadges = (lines) => lines.filter((l) => /^@\s?\d+\.\d\d$/.test(l.text));

/** How much of a slip looks misread. 0 when everything is there and the legs multiply to the total. */
export function doubts(slip) {
  if (!slip) return Infinity;
  const { legs, totalOdds } = slip;
  const onePrice = totalOdds && legs.every((l) => !l.odds);
  const blanks = legs.reduce((total, l) => total + [l.selection, l.market, l.event, l.odds || onePrice].filter((v) => !v).length, 0);
  const product = legs.reduce((total, l) => total * (l.odds ? decimalOf(l.odds) : 1), 1);
  const isOff = totalOdds && !onePrice && Math.abs(decimalOf(totalOdds) / product - 1) > 0.01;
  // A BuildABet always has more than one leg from the same match, so without that its prices were just missed.
  const isOdd = onePrice && new Set(legs.map((l) => l.event)).size === legs.length;
  return blanks + (isOdd ? 3 : 0) + 4 * Math.max(0, (slip.expectedLegs ?? 0) - legs.length) + (isOff ? 2 : 0);
}

/** The circles behind bet365's ticks and crosses. Its bars and headings are a much brighter green, and red shirts a much deeper red. */
export function tickColour(r, g, b) {
  if (r < 90 && g > 100 && g < 180 && b > 70 && b < 150 && g - r > 50) return 'WON';
  if (r > 160 && r < 235 && g > 60 && g < 135 && b > 60 && b < 135 && r - g > 65) return 'LOST';
  return null;
}
