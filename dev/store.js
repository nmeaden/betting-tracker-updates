// Saving on this device, and backups that the Android app can also read. The format is in data/Backup.kt.
import { LOOKS, ODDS_FORMATS, RESULTS, STATUSES, betOddsText, isDate, isSettled, oddsText, plainMoney, plural, profit, returned, statusOf } from './domain.js';

const APP = 'betting-tracker';
const VERSION = 2;

export class BackupError extends Error {}

const text = (value, fallback) => {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'string') throw new BackupError("That file isn't a Betting Tracker backup.");
  return value;
};
const whole = (value) => {
  if (!Number.isSafeInteger(value)) throw new BackupError("That file isn't a Betting Tracker backup.");
  return value;
};
const price = (value) => {
  if (value == null) return null;
  if (!Number.isSafeInteger(value.num) || !Number.isSafeInteger(value.den) || value.num <= 0 || value.den <= 0) throw new BackupError('That backup has damaged odds in it.');
  return { num: value.num, den: value.den };
};

function readBet(bet, id) {
  if (!bet || !Array.isArray(bet.legs) || !bet.legs.length || !(whole(bet.stakePence) > 0)) throw new BackupError('That backup has a damaged bet in it.');
  if (!isDate(bet.date)) throw new BackupError('That backup has a damaged date in it.');
  const boostedOdds = price(bet.boostedOdds);
  const legs = bet.legs.map((l) => {
    if (l?.result !== undefined && !Object.hasOwn(RESULTS, l.result)) throw new BackupError('That backup has a damaged bet in it.');
    return { sport: text(l?.sport), event: text(l.event, ''), market: text(l.market, ''), selection: text(l.selection), odds: price(l.odds), result: l.result ?? 'PENDING' };
  });
  if (!boostedOdds && legs.some((l) => !l.odds)) throw new BackupError('That backup has a bet without odds in it.');
  return {
    id, date: bet.date, stakePence: bet.stakePence, bookmaker: text(bet.bookmaker, 'Sky Bet'), boostedOdds,
    cashOutPence: bet.cashOutPence == null ? null : whole(bet.cashOutPence), notes: text(bet.notes, ''),
    // The photo itself stays on the Android phone, but its name is kept so a backup can go back there.
    photo: bet.photo == null ? null : text(bet.photo),
    confidence: Number.isInteger(bet.confidence) && bet.confidence >= 1 && bet.confidence <= 100 ? bet.confidence : null,
    ratedLate: bet.ratedLate === true, legs,
  };
}

const optional = (value) => (value == null ? null : whole(value));
const day = (value) => {
  if (!isDate(value)) throw new BackupError('That backup has a damaged date in it.');
  return value;
};

/** The same fields for reading and writing, so nothing is kept that the Android app couldn't read. */
function readGoal(goal) {
  const read = {
    pence: whole(goal.pence), stakePence: whole(goal.stakePence), folds: optional(goal.folds), lowWinPence: optional(goal.lowWinPence), highWinPence: optional(goal.highWinPence),
    since: day(goal.since), isPaused: goal.isPaused === true, start: goal.start == null ? null : day(goal.start), startOffset: whole(goal.startOffset ?? 0), milestonePence: optional(goal.milestonePence),
    hits: (goal.hits ?? []).map((x) => ({ pence: whole(x.pence), date: day(x.date), isMoved: x.isMoved === true })),
    seenLevel: whole(goal.seenLevel ?? 0), seenReached: goal.seenReached === true,
  };
  const amounts = [read.pence, read.stakePence, read.lowWinPence, read.highWinPence, read.milestonePence, ...read.hits.map((x) => x.pence)];
  if (amounts.some((x) => x !== null && x <= 0) || ![1, 2, 3, null].includes(read.folds)) throw new BackupError('That backup has a damaged goal in it.');
  return read;
}

function readLimit({ pence, kind }) {
  if (!(whole(pence) > 0) || !['STAKED', 'LOST'].includes(kind)) throw new BackupError('That backup has a damaged monthly limit in it.');
  return { pence, kind };
}

/** What the person has set up, by the names in this device's settings. Only what this app has: the Android app's other choices are left out. */
function readSettings(file) {
  const read = { goal: file.goal ? readGoal(file.goal) : null, limit: file.limit ? readLimit(file.limit) : null };
  if (Object.hasOwn(ODDS_FORMATS, file.oddsFormat ?? '')) read.oddsFormat = file.oddsFormat;
  if (Object.hasOwn(LOOKS, file.look ?? '')) read.look = file.look;
  if (typeof file.hideMoney === 'boolean') read.hideMoney = file.hideMoney;
  if (typeof file.showWinnings === 'boolean') read.headline = file.showWinnings ? 'WINNINGS' : 'PROFIT';
  return read;
}

/** Everything in a backup. `settings` is null in files from before 0.8.27, which had only bets. The photos stay in the file, because this app doesn't keep any. */
export function readBackup(json) {
  let file;
  try {
    file = JSON.parse(json);
  } catch {
    throw new BackupError("That file isn't a Betting Tracker backup.");
  }
  if (file?.app !== APP || !Number.isInteger(file.version) || !Array.isArray(file.bets)) throw new BackupError("That file isn't a Betting Tracker backup.");
  if (file.version > VERSION) throw new BackupError('That backup is from a newer version of the app.');
  return { bets: file.bets.map((bet, i) => readBet(bet, i + 1)), settings: file.settings ? readSettings(file.settings) : null, photoCount: Number.isInteger(file.photoCount) ? file.photoCount : 0 };
}

export const fromBackup = (json) => readBackup(json).bets;

/** `settings` are this device's, and go in when someone saves a backup. */
export const toBackup = (bets, settings) => JSON.stringify({
  app: APP, version: VERSION, bets: bets.map(({ id, ...bet }) => bet),
  settings: settings && {
    goal: settings.goal ? readGoal(settings.goal) : null, limit: settings.limit ?? null, oddsFormat: settings.oddsFormat ?? 'DECIMAL', showWinnings: settings.headline === 'WINNINGS', look: settings.look ?? 'NIGHT', hideMoney: settings.hideMoney === true,
  },
}, null, 2);

/** Quotes the value, and stops a spreadsheet from running text that starts like a formula. */
function cell(value) {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[,"\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** One row per leg, with the bet's own figures only on its first row so columns can be summed. */
export function toCsv(bets) {
  const rows = ['Date,Bookmaker,Bet result,Stake,Odds,Returned,Profit,Leg,Sport,Event,Market,Selection,Leg odds,Leg result,Notes,Confidence %,Confidence given'];
  for (const bet of [...bets].sort((a, b) => (a.date === b.date ? a.id - b.id : a.date < b.date ? -1 : 1))) {
    bet.legs.forEach((leg, i) => {
      const first = i === 0;
      const settled = isSettled(bet);
      const money = first ? [plainMoney(bet.stakePence), betOddsText(bet), settled ? plainMoney(returned(bet)) : '', settled ? plainMoney(profit(bet)) : ''] : ['', '', '', ''];
      const rating = first && bet.confidence != null ? [bet.confidence, bet.ratedLate ? 'After the result' : 'Before the result'] : ['', ''];
      rows.push([
        bet.date, cell(bet.bookmaker), STATUSES[statusOf(bet)], ...money, i + 1, cell(leg.sport), cell(leg.event), cell(leg.market), cell(leg.selection),
        leg.odds ? oddsText(leg.odds) : '', RESULTS[leg.result], first ? cell(bet.notes) : '', ...rating,
      ].join(','));
    });
  }
  return `${rows.join('\r\n')}\r\n`;
}

/** What restoring does to what is on this device now. */
export function restoreWarning({ bets, settings, photoCount }, now) {
  const lost = settings ? [now.settings.goal && !settings.goal && 'long-term goal', now.settings.limit && !settings.limit && 'monthly limit'].filter(Boolean) : [];
  return [
    `The backup has ${plural(bets.length, 'bet')}.`,
    settings ? `It will replace the ${plural(now.bets.length, 'bet')}, goal, monthly limit and settings on this device, and that can't be undone.`
      : `It will replace the ${plural(now.bets.length, 'bet')} on this device, and that can't be undone. It's an older file, so your goal and settings stay as they are.`,
    lost.length && `It has no ${lost.join(' or ')}, so yours will be removed.`,
    photoCount && "Its slip photos won't show here, because only the Android app keeps them.",
  ].filter(Boolean).join(' ');
}

const newestFirst = (a, b) => (a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1);

/** Everything this device remembers. Other sites on the same address share its storage, so the names start with "dev-bets.". */
export class Store {
  constructor(storage) {
    this.storage = storage;
    this.load();
  }

  load() {
    const saved = this.storage.getItem('dev-bets.all');
    // A failure here must stop the app: carrying on would save an empty list over bets that are still there.
    this.bets = saved ? fromBackup(saved).sort(newestFirst) : [];
    this.settings = JSON.parse(this.storage.getItem('dev-bets.settings') ?? '{}');
  }

  /** Throws when the device has no room, leaving what was there before. */
  replaceAll(bets) {
    // Saved oldest first, because loading numbers them in that order and the numbers decide which of a day's bets is newest.
    this.storage.setItem('dev-bets.all', toBackup([...bets].sort((a, b) => a.id - b.id)));
    this.bets = [...bets].sort(newestFirst);
  }

  /** Backup files list the newest bet first, as the Android app does. */
  restore({ bets, settings }) {
    const before = this.settings;
    if (settings) this.keep({ ...before, ...settings });
    try {
      this.replaceAll([...bets].reverse().map((bet, i) => ({ ...bet, id: i + 1 })));
    } catch (error) {
      if (settings) this.keep(before);
      throw error;
    }
  }

  /** Adds a bet without an id, or changes the one that has it. */
  save(bet) {
    const next = bet.id ? this.bets.map((b) => (b.id === bet.id ? bet : b)) : [...this.bets, { ...bet, id: Math.max(0, ...this.bets.map((b) => b.id)) + 1 }];
    this.replaceAll(next);
  }

  remove(id) {
    this.replaceAll(this.bets.filter((b) => b.id !== id));
  }

  set(name, value) {
    this.keep({ ...this.settings, [name]: value });
  }

  keep(settings) {
    this.storage.setItem('dev-bets.settings', JSON.stringify(settings));
    this.settings = settings;
  }
}
