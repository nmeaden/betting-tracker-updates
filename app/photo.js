// Finds the text in a slip photo, on the phone itself, and hands it to slip.js. The reader is several megabytes, so it's only
// fetched the first time someone uses it. sw.js keeps it after that.
import { joinScreens } from './join.js';
import { addMissed, doubts, isDabble, pricesWithBadges, readDabbleScreens, readSlip, tickColour, tidyLines, withBright } from './slip.js';

/** Widths the reader does well at, which are about those of a phone's screenshot. The rest are for when the first doesn't add up. */
const WIDTHS = [1440, 1290, 1600];
/** iPhones refuse to draw anything bigger than this. */
const MOST_PIXELS = 16_000_000;

export class ReaderError extends Error {}

async function opened(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function drawn(image, wanted) {
  const { naturalWidth: width, naturalHeight: height } = image;
  const scale = Math.min(wanted / width, 2, Math.sqrt(MOST_PIXELS / (width * height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Reads one bet from a photo of its slip, or from several screenshots that overlap. `slip` is null when they don't look like
 * one, and `left` is how many screenshots didn't join on to the rest. Throws a ReaderError when the reader itself couldn't be
 * fetched or started.
 */
export async function readPhotos(files) {
  const images = [];
  for (const file of files) images.push(await opened(file));
  const worker = await startReader();
  try {
    // A screenshot is sharpest left at its own size. Several have to be the same width to join up.
    const { naturalWidth: own } = images[0];
    const first = own >= 1080 && own <= 1600 ? own : WIDTHS[0];
    let best = null;
    for (const width of [first, ...WIDTHS.filter((w) => Math.abs(w - first) > 50)].slice(0, 3)) {
      const screens = [];
      for (const image of images) screens.push(await linesIn(worker, drawn(image, width)));
      const dabble = readDabbleScreens(screens);
      const { lines, left } = dabble ? { left: 0 } : joinScreens(screens);
      const slip = dabble?.slip ?? readSlip(lines);
      const doubt = doubts(slip) + left * 10;
      if (!best || doubt < best.doubt) best = { slip, left, doubt };
      // A picture that isn't a slip gets one more look, not two.
      if (best.doubt === 0 || (!best.slip && width !== first)) break;
    }
    return best;
  } finally {
    worker.terminate();
  }
}

async function startReader() {
  const here = (path) => new URL(`reader/${path}`, import.meta.url).href;
  try {
    const { default: { createWorker } } = await import('./reader/tesseract.esm.min.js');
    return await createWorker('eng', 1, {
      workerPath: here('worker.min.js'), corePath: here('tesseract-core-simd-lstm.wasm.js'), langPath: here('').replace(/\/$/, ''),
      workerBlobURL: false, cacheMethod: 'none', errorHandler: () => {},
    });
  } catch (error) {
    throw new ReaderError('The slip reader could not start.', { cause: error });
  }
}

async function linesIn(worker, canvas) {
  // One way of telling text from background finds nearly everything. The other finds white writing on coloured headings.
  const look = async (picture, method) => {
    await worker.setParameters({ tessedit_pageseg_mode: '11', thresholding_method: method }); // 11 is text scattered about, not a page.
    const { data } = await worker.recognize(picture, {}, { blocks: true, text: false });
    return tidyLines((data.blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).map((l) => l.words.map((w) => ({
      text: w.text, confidence: w.confidence, left: w.bbox.x0, top: w.bbox.y0, right: w.bbox.x1, bottom: w.bbox.y1,
    }))));
  };
  const found = addMissed(await look(canvas, '0'), await look(canvas, '2'));
  const lines = isDabble(found) ? withBright(found, await look(brightest(canvas), '0')) : found;
  return [...lines.map((l) => withTick(l, canvas)), ...pricesWithBadges(lines).flatMap((l) => badgeUnder(l, canvas))];
}

/** Only the brightest text, in black on white. It drops grey text, such as a price that has been crossed out. */
function brightest(canvas) {
  const copy = document.createElement('canvas');
  [copy.width, copy.height] = [canvas.width, canvas.height];
  const context = copy.getContext('2d');
  const picture = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  const { data } = picture;
  for (let i = 0; i < data.length; i += 4) data.fill(Math.max(data[i], data[i + 1], data[i + 2]) > 200 ? 0 : 255, i, i + 3);
  context.putImageData(picture, 0, 0);
  return copy;
}

/** The badges are too small to read reliably, but their colours are plain: red for lost and green for won. */
function badgeUnder(line, canvas) {
  const tall = line.bottom - line.top;
  const box = { left: line.left, top: line.bottom, right: line.right, bottom: Math.min(canvas.height, line.bottom + tall * 4) };
  if (box.bottom - box.top < 1 || box.right - box.left < 1) return [];
  const { data } = canvas.getContext('2d').getImageData(box.left, box.top, box.right - box.left, box.bottom - box.top);
  let red = 0;
  let green = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    if (r > 170 && g < 100 && b < 100) red++;
    else if (g > 90 && g - r > 40 && g - b > 40) green++;
  }
  const enough = data.length / 4 * 0.15;
  if (Math.max(red, green) < enough) return [];
  return [{ ...box, text: red > green ? 'Lost' : 'Won' }];
}

/** bet365 puts a tick on a green circle, or a cross on a red one, just left of a selection. The text reader can take it for a letter. */
function withTick(line, canvas) {
  const tall = line.bottom - line.top;
  const [left, top] = [Math.max(0, Math.round(line.left - tall * 2.2)), Math.max(0, Math.round((line.top + line.bottom) / 2 - tall * 0.7))];
  const { data } = canvas.getContext('2d').getImageData(left, top, Math.max(1, Math.round(line.left + tall * 1.2) - left), Math.max(1, Math.round(tall * 1.4)));
  let red = 0;
  let green = 0;
  for (let i = 0; i < data.length; i += 4) {
    const tick = tickColour(data[i], data[i + 1], data[i + 2]);
    if (tick === 'LOST') red++;
    else if (tick === 'WON') green++;
  }
  return Math.max(red, green) < tall * tall * 0.2 ? line : { ...line, tick: red > green ? 'LOST' : 'WON' };
}
