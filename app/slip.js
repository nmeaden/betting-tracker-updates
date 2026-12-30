// Turns the lines of text found in a slip photo into a bet. The rules match SlipReader.kt, OnePriceReader.kt and
// Bet365Reader.kt in the Android app, so change them together. A line is {text, left, top, right, bottom}, in pixels.
import { RESULTS, decimalOf, isDate, parseMoney, parseOdds } from './domain.js';

const middle = (line) => Math.trunc((line.top + line.bottom) / 2);
const height = (line) => line.bottom - line.top;
const sameRow = (a, b) => Math.abs(middle(a) - middle(b)) < Math.max(height(a), height(b));
const byTop = (a, b) => a.top - b.top;
const hasLetter = (text) => /\p{L}/u.test(text);
const letters = (text) => (text.match(/\p{L}/gu) ?? []).length;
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
const NOT_A_LEG = /£|\b(returns?|stake|odds|cash ?out|fold|treble|double)\b/i;
const MARKET_WORDS = /\b(result|winner|score|scorer|goals?|handicap|total|over|under|chance|draw no bet|money ?line|spread|points|betting|sets?|180s?|checkout|touchdown|corners|cards|half)\b/i;
const MONEY = /(\d[\d,]*\.\d{2})$/;
const DATE = /(\d{1,2})\s*([A-Za-z]{3,9})\s*(\d{4})/;
const FIXTURE = /\s(@|v|vs)\s+(?=\d*[a-z])/i;
const SCORE_OR_CLOCK = whole(/(FT|HT|AET|Pens|Q\d|OT|\d{1,3}['’)]|\d{1,3}|\d{1,2}:\d{2}.*)/i);
const FOLD = whole(/(\d{1,2})[ -]?folds?\b.*/i);
const FOOTER = whole(/(Bet ID|Placed|Settled|Cash ?Out|Potential Returns|\d{1,2}[ -]?Folds?|Treble|Double)\b.*/i);

/** Reads a Sky Bet or bet365 slip. Null when it doesn't look like either. Anything unclear is left out for the person to fill in. */
export function readSlip(lines) {
  const sorted = joinTeams(lines.map((l) => ({ ...l, text: l.text.replace(MISREAD_AT, '@').trim() })).filter((l) => l.text).sort(byTop));
  return readBet365Slip(sorted) ?? readBetslip(sorted) ?? readSkyBetSlip(sorted) ?? readOnePriceSlip(sorted);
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
 * legs have no prices, as in a BuildABet. The Android app doesn't have this one yet.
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
  const details = lines.flatMap((line, i) => (isDetail(line, i) ? [i] : []));
  if (!details.length) return null;
  const isEnd = (line) => FOOTER.test(line.text) || foldSize(line.text) !== null || NOT_A_LEG.test(line.text);
  let end = lines.findIndex((line, i) => i > details.at(-1) && isEnd(line));
  if (end < 0) end = lines.length;
  const legs = details.map((at, i) => {
    const selection = lines[at - 1];
    const next = details[i + 1] ?? end + 1;
    const cut = dashes(lines[at].text).at(-1);
    const match = [lines[at].text.slice(cut.index + cut[0].length), ...lines.slice(at + 1, next - 1).map((l) => l.text)].join(' ').trim();
    if (!selection || (i > 0 && at - 1 === details[i - 1])) return null;
    const until = lines[next - 1]?.top ?? Infinity;
    const market = marketFrom(lines[at].text.slice(0, cut.index), selection.text);
    const event = FIXTURE.test(match) ? match : match.replace(LOST_AT, ' @ ');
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

function placedOn(lines) {
  const label = lines.find((l) => startsWith(l, 'Placed'));
  if (!label) return null;
  return firstOf(lines.filter((l) => sameRow(l, label)), (l) => {
    const found = DATE.exec(l.text);
    const month = found ? ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(found[2].slice(0, 3).toLowerCase()) + 1 : 0;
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
  ['Football', /\b(full time result|asian handicap|stoppage time|both teams|double chance|draw no bet|goals?|goalscorer|corners|premier league|championship|league (one|two)|FA cup|la liga|serie a|bundesliga|ligue 1)\b/i],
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

// ---- bet365 ----

/** The heading of a bet365 bet: "£5.00 Trebles". Text readers often lose the pound sign. */
const HEADING_365 = whole(/\D{0,2}(\d[\d,]*\.\d{2})\s*(Singles?|Doubles?|Trebles?|(\d{1,2})[ -]?Folds?)/i);
const PRICED = whole(/(.*[A-Za-z].*?)\s+(\d{1,3}\.\d{2,3}|\d{1,3}\/\d{1,3})/);
const BESIDES_TEAMS = whole(/\d*['’]?\s*\+?\s*Stoppage Time|Lead by|Share|Edit Bet|Cash ?Out.*|Bet Builder|.*Early Payout.*/i);

/**
 * Reads the first bet on a "My Bets" screen. Each leg is its selection and price on one row, then the market, then the two
 * teams on rows of their own. There is no total price and no date. Each leg's result is only a coloured tick, so results are
 * known only when the whole bet won.
 */
function readBet365Slip(lines) {
  const rows = joinRows(lines);
  const head = rows.find((l) => HEADING_365.test(l.text));
  if (!head) return null;
  const [, stake, kind, folds] = HEADING_365.exec(head.text);
  const end = rows.find((l) => l.top > head.bottom && startsWith(l, 'Stake'))?.top ?? Infinity;
  const body = rows.filter((l) => l.top >= head.bottom && middle(l) < end);
  const starts = body.filter((l) => PRICED.test(l.text));
  if (!starts.length) return null;

  const won = lines.some((l) => is(l, 'Won') && l.bottom > head.top - height(head) * 2 && l.top < head.bottom);
  const legs = starts.map((line, i) => {
    const [, selection, odds] = PRICED.exec(line.text);
    const below = body.filter((l) => l.top > middle(line) && l.top < (starts[i + 1]?.top ?? Infinity));
    // Scores and running totals are over on the right.
    const words = below.filter((l) => l.left < line.left + height(line) * 2 && !BESIDES_TEAMS.test(l.text) && !resultCalled(l.text)).map((l) => l.text);
    const [market = '', ...sides] = words;
    // A team's shirt can be read as a number.
    const teams = sides.map((t) => t.replace(/^\d+%?\s+(?=\p{L}{3})/u, ''));
    const event = teams.find((t) => FIXTURE.test(t)) ?? (teams.length >= 2 ? teams.slice(-2).join(' v ') : '');
    return {
      selection: selection.trim(), market, event, odds: parseOdds(odds), result: below.some((l) => is(l, 'Void')) ? 'VOID' : won ? 'WON' : 'PENDING',
      sport: guessSport(event, market, below.map((l) => l.text).join(' ')),
    };
  });
  return {
    legs, expectedLegs: folds ? Number(folds) : ['s', 'd', 't'].indexOf(kind[0].toLowerCase()) + 1,
    totalOdds: null, stakePence: parseMoney(stake) || null, placed: null, cashOutPence: null, bookmaker: 'bet365',
  };
}

/** Joins text on the same row that sits close together, because a selection and its price can be read separately. */
function joinRows(lines) {
  const joined = [];
  // Ticks and team shirts can be read as a stray letter or two.
  for (const line of lines.filter((l) => /\d/.test(l.text) || letters(l.text) > 2).sort((a, b) => a.left - b.left)) {
    const at = joined.findIndex((l) => Math.abs(middle(l) - middle(line)) < Math.trunc(Math.min(height(l), height(line)) / 2) && line.left - l.right >= -5 && line.left - l.right <= height(line) * 2);
    if (at < 0) joined.push(line);
    else {
      const before = joined[at];
      joined[at] = { text: `${before.text} ${line.text}`, left: before.left, top: Math.min(before.top, line.top), right: line.right, bottom: Math.max(before.bottom, line.bottom) };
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
    while (kept.length && isIcon(kept.at(-1))) kept.pop();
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
