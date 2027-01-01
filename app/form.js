// Adding and editing a bet. The rules match ui/BetForm.kt in the Android app.
import { addDays, decimalOf, exactIn, exactOdds, moneyLine, parseMoney, parseOdds, plainMoney, lossesBefore, lossesNote, ruleBreaks, GOAL, showCombined, showOdds } from './domain.js';
import { button, field, h, heading, panel, resultPicker, row, small, spread } from './ui.js';

const MARKETS = {
  Football: ['Match result', 'Both teams to score', 'Over/under goals', 'Double chance', 'Draw no bet', 'Asian handicap', 'Anytime scorer'],
  NBA: ['Moneyline', 'Point spread', 'Total points', 'Player points'],
  NFL: ['Moneyline', 'Point spread', 'Total points', 'Anytime touchdown'],
  Tennis: ['Match winner', 'Set betting', 'Total games'],
  Darts: ['Match winner', 'Handicap', 'Total sets', 'Most 180s'],
};

const newLeg = () => ({ sport: 'Football', event: '', market: '', selection: '', odds: '', result: 'PENDING' });
export const newDraft = (today) => ({
  id: null, date: today, stake: '5.00', bookmaker: 'Sky Bet', legs: [newLeg(), newLeg(), newLeg()], boost: '', cashOut: '', notes: '', photo: null, confidence: null, savedLate: null,
});

export const draftFromPick = (pick, today) => ({
  ...newDraft(today), date: pick.date,
  legs: pick.legs.map((l) => ({ sport: l.sport, event: l.event, market: l.market, selection: l.selection, odds: l.odds, result: 'PENDING' })),
});

export const draftFromBet = (bet) => ({
  id: bet.id, date: bet.date, stake: plainMoney(bet.stakePence), bookmaker: bet.bookmaker,
  legs: bet.legs.map((l) => ({ ...l, odds: l.odds ? exactOdds(l.odds) : '' })),
  boost: bet.boostedOdds ? exactOdds(bet.boostedOdds) : '', cashOut: bet.cashOutPence == null ? '' : plainMoney(bet.cashOutPence),
  notes: bet.notes, photo: bet.photo, confidence: bet.confidence, savedLate: bet.confidence == null ? null : bet.ratedLate,
});

/** With its odds written in the chosen format, except any that would shift. */
export function draftShowing(draft, format) {
  const shown = (text) => (parseOdds(text) ? exactIn(parseOdds(text), format) : text);
  return { ...draft, legs: draft.legs.map((l) => ({ ...l, odds: shown(l.odds) })), boost: shown(draft.boost) };
}
/** Number keyboards have no slash. */
export const oddsKeyboard = (format) => (format === 'FRACTION' ? 'text' : 'decimal');

/** One price for the whole bet, so legs may go without. */
const hasOnePrice = (d) => parseOdds(d.boost) !== null && d.legs.some((l) => !l.odds.trim());
/** Some of the result is known, so a confidence given now has the help of hindsight. */
const isLate = (d) => d.savedLate ?? (d.cashOut.trim() !== '' || d.legs.some((l) => l.result !== 'PENDING'));

/** Null while anything required is missing or can't be read. */
export function betFromDraft(d) {
  const stakePence = parseMoney(d.stake);
  const boostedOdds = d.boost.trim() ? parseOdds(d.boost) : null;
  const cashOutPence = d.cashOut.trim() ? parseMoney(d.cashOut) : null;
  if (!stakePence || !d.date || (d.boost.trim() && !boostedOdds) || (d.cashOut.trim() && cashOutPence === null)) return null;
  const legs = d.legs.map((l) => ({ sport: l.sport.trim(), event: l.event.trim(), market: l.market.trim(), selection: l.selection.trim(), odds: parseOdds(l.odds), result: l.result }));
  if (legs.some((l, i) => !l.sport || !l.selection || (!l.odds && !(boostedOdds && !d.legs[i].odds.trim())))) return null;
  return {
    id: d.id, date: d.date, stakePence, bookmaker: d.bookmaker.trim() || 'Sky Bet', boostedOdds, cashOutPence, notes: d.notes.trim(), photo: d.photo,
    confidence: d.confidence, ratedLate: d.confidence !== null && isLate(d), legs,
  };
}

/** Uses the app's own spelling of a market where there is one, so filters don't split it in two. */
function tidyMarket(read) {
  const known = {
    'full time result': 'Match result', 'total goals': 'Over/under goals',
    'any time touchdown scorer': 'Anytime touchdown', 'anytime touchdown scorer': 'Anytime touchdown',
  }[read.toLowerCase()];
  return known ?? Object.values(MARKETS).flat().find((m) => m.toLowerCase() === read.toLowerCase()) ?? read;
}

/** The form filled in from a slip, or null when some of it has already been typed. */
export function draftWithSlip(draft, slip, pastLegs) {
  if (draft.legs.some((l) => l.selection.trim() || l.event.trim() || l.odds.trim())) return null;
  const legs = slip.legs.map((l) => ({
    // Left blank when unknown, so the form asks instead of quietly filing it under the wrong sport.
    sport: l.sport ?? pastLegs.find((p) => p.selection.toLowerCase() === l.selection.toLowerCase())?.sport ?? '',
    event: l.event, market: tidyMarket(l.market), selection: l.selection, odds: l.odds ? exactOdds(l.odds) : '', result: l.result,
  }));
  const wanted = Math.max(legs.length, slip.expectedLegs ?? 3);
  const product = slip.legs.reduce((total, l) => total * (l.odds ? decimalOf(l.odds) : 1), 1);
  // The slip rounds its prices, so only a clear gap from the legs' own total counts as a boost.
  const isBoost = slip.totalOdds && (slip.legs.every((l) => !l.odds) || (legs.length === wanted && slip.legs.every((l) => l.odds) && decimalOf(slip.totalOdds) > product * 1.01));
  while (legs.length < wanted) legs.push(newLeg());
  return {
    ...draft, legs, bookmaker: slip.bookmaker ?? draft.bookmaker, date: slip.placed ?? draft.date,
    // The usual stake would look like it came from the picture.
    stake: slip.stakePence ? plainMoney(slip.stakePence) : slip.isPartial ? '' : draft.stake, boost: isBoost ? exactOdds(slip.totalOdds) : '',
    slipOdds: slip.totalOdds && exactOdds(slip.totalOdds), cashOut: slip.cashOutPence == null ? '' : plainMoney(slip.cashOutPence),
  };
}

/** What to tell the person once a photo has been read. */
export function slipNote(slip, draft, left = 0) {
  if (!slip) return "The slip couldn't be read, so please type it in.";
  if (left) return `${left === 1 ? "One screenshot doesn't" : `${left} screenshots don't`} overlap with the rest, so this may not be the whole bet. Go back and pick them again, with the last leg of each one showing at the top of the next.`;
  if (slip.isPartial) return 'Only part of this bet is in the picture. You can go back and pick several screenshots of it together, or fill in the blanks, remove any leg that shouldn\'t be there, and check the rest.';
  if (draft.legs.some((l) => !l.selection || !l.event || !l.market || !l.sport) || (draft.legs.some((l) => !l.odds) && !hasOnePrice(draft))) {
    return "Filled in from your slip, but some of it wasn't clear. Fill in the blanks and check the rest.";
  }
  if (hasOnePrice(draft)) return 'Filled in from your slip, which has one price for the whole bet, so the legs have no odds. Check the date and the rest before you save.';
  return slip.placed ? 'Filled in from your slip. Check it before you save.' : "Filled in from your slip, which doesn't show when it was placed. Check the date and the rest before you save.";
}

/** Says when the legs can't be right, because they multiply to more or less than the total. */
export function oddsWarning(d, format) {
  const prices = d.legs.map((l) => parseOdds(l.odds));
  if (prices.some((p) => !p)) return null;
  const product = prices.reduce((all, p) => all * decimalOf(p), 1);
  const boost = parseOdds(d.boost);
  // A boost only ever raises the price.
  if (boost && decimalOf(boost) < product * 0.99) return `Your legs multiply to ${showCombined(prices, format)}, which is more than the total odds of ${showOdds(boost, format)}. Check each leg's odds.`;
  if (boost || !d.slipOdds || Math.abs(decimalOf(parseOdds(d.slipOdds)) / product - 1) <= 0.01) return null;
  return `Your legs multiply to ${showCombined(prices, format)}, but the slip says ${showOdds(parseOdds(d.slipOdds), format)}. Check each leg's odds.`;
}

/** Draws the form into `root`. `draft` is changed as the person types. */
export function drawForm(root, { draft, bets, today, note, caution, format, goal, onSave }) {
  const pastLegs = bets.flatMap((b) => b.legs);
  const sports = [...new Set([...Object.keys(MARKETS), ...pastLegs.map((l) => l.sport)])];
  let showErrors = false;
  const legsBox = h('div', { class: 'stack' });
  const foot = h('div', { class: 'stack' });
  const confidenceBox = h('div');

  const input = (target, key, props = {}, isBad = () => false) => {
    const element = h('input', {
      type: 'text', autocomplete: 'off', value: target[key], ...props,
      oninput: () => { target[key] = element.value; refresh(); },
    });
    element.isBad = isBad;
    return element;
  };
  const decimals = { inputmode: 'decimal' };
  const names = { autocapitalize: 'words', spellcheck: 'false' };

  /** Odds typed the other way are repeated underneath in the chosen one. */
  function oddsField(label, target, key, [decimal, fraction], isBad) {
    const inFractions = format === 'FRACTION';
    const other = h('span', { class: 'small' });
    const element = input(target, key, { inputmode: oddsKeyboard(format), placeholder: `Like ${inFractions ? fraction : decimal}` }, isBad);
    const repeat = () => {
      const odds = element.value.includes('/') !== inFractions && parseOdds(element.value);
      const text = odds ? showOdds(odds, format) : '';
      other.textContent = !text || text.toLowerCase() === element.value.trim().toLowerCase() ? '' : inFractions ? `About ${text}` : `${text} as a decimal`;
    };
    element.addEventListener('input', repeat);
    repeat();
    const box = field(label, element);
    box.append(other);
    return box;
  }

  function legPanel(leg, i) {
    const lists = `markets-${i}`;
    const marketList = h('datalist', { id: lists });
    const fillMarkets = () => marketList.replaceChildren(
      ...[...new Set([...(MARKETS[leg.sport] ?? []), ...pastLegs.filter((l) => l.sport === leg.sport).map((l) => l.market)])].filter(Boolean).map((m) => h('option', { value: m })));
    fillMarkets();
    const other = field('Which sport?', input(leg, 'sport', names, () => !leg.sport.trim()));
    const select = h('select', {
      onchange: () => {
        leg.sport = select.value === 'other' ? '' : select.value;
        other.hidden = select.value !== 'other';
        other.querySelector('input').value = leg.sport;
        fillMarkets();
        refresh();
      },
    }, [...new Set([...sports, leg.sport])].filter(Boolean).map((s) => h('option', { value: s }, s)), h('option', { value: 'other' }, 'Another sport'));
    select.value = leg.sport || 'other';
    other.hidden = select.value !== 'other';
    return panel(
      spread(heading(`Leg ${i + 1}`), draft.legs.length > 1 && button('Remove', () => { draft.legs.splice(i, 1); drawLegs(); }, { kind: 'text', 'aria-label': `Remove leg ${i + 1}` })),
      field('Sport', select), other,
      field('Match', input(leg, 'event', names)),
      field('Market', input(leg, 'market', { list: lists }), null), marketList,
      field('Selection', input(leg, 'selection', names, () => !leg.selection.trim())),
      oddsField('Odds', leg, 'odds', ['1.91', '10/11'], () => (leg.odds.trim() ? !parseOdds(leg.odds) : !hasOnePrice(draft))),
      resultPicker(leg.result, `leg ${i + 1}`, (result) => { leg.result = result; refresh(); drawConfidence(); }));
  }

  function drawLegs() {
    legsBox.replaceChildren(...draft.legs.map(legPanel), button('Add another leg', () => { draft.legs.push(newLeg()); drawLegs(); }));
    refresh();
  }

  function drawConfidence() {
    const locked = draft.savedLate !== null;
    const late = isLate(draft);
    const shown = () => (draft.confidence === null ? 'Not set' : `${draft.confidence}%`);
    const label = h('strong', {}, shown());
    const slider = locked ? null : h('input', {
      type: 'range', min: 0, max: 100, step: 5, value: draft.confidence ?? 0, 'aria-label': 'How sure you are that the bet wins', 'aria-valuetext': shown(),
      // The far left means no answer, so a slider nobody touched never counts as a guess.
      oninput: () => { draft.confidence = Number(slider.value) || null; label.textContent = shown(); slider.setAttribute('aria-valuetext', shown()); refresh(); },
    });
    confidenceBox.replaceChildren(panel(
      spread(heading(late ? 'How sure were you?' : 'How sure are you?'), label), slider,
      small(locked ? `Locked in when you saved it${late ? ', after the result was known.' : '.'}`
        : late ? "Slide to how likely you thought it was that the whole bet would win. It will be marked as added after the result, and it's locked once you save."
          : "Slide to how likely you think it is that the whole bet wins. It's locked once you save.")));
  }

  function refresh() {
    for (const element of root.querySelectorAll('input')) if (element.isBad) element.setAttribute('aria-invalid', String(element.isBad() && (showErrors || element.value.length > 2)));
    const bet = betFromDraft(draft);
    const warning = oddsWarning(draft, format);
    const lines = [];
    if (hasOnePrice(draft) && draft.legs.some((l) => l.result === 'VOID')) lines.push(h('p', {}, 'If the bookmaker changed the price after a leg was void, change the total odds to match.'));
    if (warning) lines.push(h('p', { class: 'error' }, warning));
    const breaks = bet && goal && !goal.isPaused ? ruleBreaks(goal, bet) : [];
    if (breaks.length) lines.push(h('section', { class: 'panel outside', role: 'status' }, heading('Outside your rules'), [...breaks, lossesNote(lossesBefore(bets, bet))].filter(Boolean).map((line) => h('p', {}, line)), small(GOAL.outside)));
    if (bet) {
      lines.push(heading(moneyLine(bet, format)));
      if (bet.confidence !== null && draft.savedLate === null) lines.push(h('p', {}, `Saving locks your confidence at ${bet.confidence}%.`));
    } else if (showErrors) {
      lines.push(h('p', { class: 'error', role: 'alert' }, 'Each leg needs a sport, a selection and odds, and the bet needs a stake and a date. Legs can go without odds if you fill in the total.'));
    }
    foot.replaceChildren(...lines);
  }

  const save = () => {
    const bet = betFromDraft(draft);
    if (bet) return onSave(bet);
    showErrors = true;
    refresh();
    root.querySelector('[aria-invalid="true"]')?.focus();
  };

  root.replaceChildren(
    note ? h('p', {}, note) : '',
    caution ? small(caution) : '',
    panel(row(
      field('Stake', input(draft, 'stake', decimals, () => !parseMoney(draft.stake)), '£'),
      field('Date', input(draft, 'date', { type: 'date', max: addDays(today, 365) }, () => !draft.date)))),
    legsBox, confidenceBox,
    panel(heading('Optional'),
      small('Fill in the total odds if the bookmaker gave one price for the whole bet, like a BuildABet, or boosted the price. Legs can then be left without odds.'),
      oddsField('Total odds', draft, 'boost', ['4.51', '7/2'], () => draft.boost.trim() !== '' && !parseOdds(draft.boost)),
      field('Cashed out for', input(draft, 'cashOut', { ...decimals, onchange: drawConfidence }, () => draft.cashOut.trim() !== '' && parseMoney(draft.cashOut) === null), '£'),
      field('Bookmaker', input(draft, 'bookmaker', names)),
      field('Notes', input(draft, 'notes', { autocapitalize: 'sentences' }))),
    foot, button(draft.id ? 'Save changes' : 'Save bet', save, { kind: 'filled' }));
  drawLegs();
  drawConfidence();
}
