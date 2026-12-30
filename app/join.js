// Joins several screenshots of one long bet, by finding where the same rows show in two of them. The rules match
// SlipJoiner.kt in the Android app, so change them together.
import { height, joinRows, letters, middle, withoutIcon } from './slip.js';

/** Rows cut in half or misread at the edge of a screen, which needn't match. */
const LOOSE_ENDS = 3;

/**
 * `screens` has the lines found in each screenshot, in any order. They have to be the same width. Gives back the lines of the
 * longest bet they make, as if it was one tall screenshot, and how many of them didn't overlap with it.
 */
export function joinScreens(screens) {
  let pieces = screens.map((lines) => ({ lines, count: 1 }));
  for (;;) {
    let best = null;
    pieces.forEach((a, i) => pieces.slice(i + 1).forEach((b) => {
      const found = overlapOf(rowsOf(a.lines), rowsOf(b.lines));
      if (found && (!best || found.length > best.found.length)) best = { a, b, found };
    }));
    if (!best) break;
    const { a, b } = best;
    pieces = [...pieces.filter((p) => p !== a && p !== b), { lines: joinPair(a.lines, b.lines, best.found), count: a.count + b.count }];
  }
  const longest = pieces.reduce((most, p) => (p.count > most.count ? p : most));
  return { lines: longest.lines, left: screens.length - longest.count };
}

/** The rows down the left, which stay the same when a score or a cash out offer changes. The menu at the bottom is left out. */
function rowsOf(lines) {
  const menu = lines.find((l) => l.text.toLowerCase() === 'all sports');
  const width = Math.max(...lines.map((l) => l.right));
  return joinRows(lines.filter((l) => !menu || l.top < menu.top - height(menu) * 3.5))
    .filter((l) => l.left < width * 0.35 && letters(l.text) >= 3)
    .map((l) => ({ top: l.top, text: withoutIcon(l.text).toLowerCase().replace(/[^\p{L}\p{N}/]/gu, '') }));
}

/**
 * The rows two screenshots share, as pairs of positions, or null when they don't overlap. They must run from the start of one
 * to the end of one, because two bets can share a few selections in the middle.
 */
function overlapOf(a, b) {
  // The best run of matching rows, allowing for one that only one of them has.
  const scores = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  let end = [0, 0];
  const match = (i, j) => (isSame(a[i - 1].text, b[j - 1].text) ? 2 : -2);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      scores[i][j] = Math.max(0, scores[i - 1][j - 1] + match(i, j), scores[i - 1][j] - 1, scores[i][j - 1] - 1);
      if (scores[i][j] > scores[end[0]][end[1]]) end = [i, j];
    }
  }
  const pairs = [];
  for (let [i, j] = end; scores[i][j] > 0;) {
    if (scores[i][j] === scores[i - 1][j - 1] + match(i, j)) {
      if (match(i, j) > 0) pairs.unshift([i - 1, j - 1]);
      i--;
      j--;
    } else if (scores[i][j] === scores[i - 1][j] - 1) i--;
    else j--;
  }
  // Markets come up again and again, so something has to match that is only there once.
  const isOnce = (rows, at) => rows.filter((r) => isSame(r.text, rows[at].text)).length === 1;
  if (pairs.length < 2 || !pairs.some(([i, j]) => isOnce(a, i) && isOnce(b, j))) return null;
  const [first, last] = [pairs[0], pairs.at(-1)];
  if (Math.min(...first) > LOOSE_ENDS || Math.min(a.length - 1 - last[0], b.length - 1 - last[1]) > LOOSE_ENDS) return null;
  return pairs;
}

function joinPair(a, b, pairs) {
  const [rowsA, rowsB] = [rowsOf(a), rowsOf(b)];
  const [first, last] = [pairs[0], pairs.at(-1)];
  const isAUpper = first[0] >= first[1];
  const isALower = rowsA.length - last[0] >= rowsB.length - last[1];
  if (isAUpper === isALower) return isAUpper ? a : b;
  // The middle of what they share is furthest from both edges.
  const [i, j] = pairs[Math.floor(pairs.length / 2)];
  const [upper, lower, upperCut, lowerCut] = isAUpper ? [a, b, rowsA[i].top, rowsB[j].top] : [b, a, rowsB[j].top, rowsA[i].top];
  const down = upperCut - lowerCut;
  return [...upper.filter((l) => middle(l) < upperCut), ...lower.filter((l) => middle(l) >= lowerCut).map((l) => ({ ...l, top: l.top + down, bottom: l.bottom + down }))];
}

/** Allows for about one misread letter in five. */
function isSame(a, b) {
  const most = Math.floor(Math.max(a.length, b.length) / 5);
  if (Math.abs(a.length - b.length) > most) return false;
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length] <= most;
}
