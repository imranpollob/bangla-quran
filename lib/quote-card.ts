import { toBnDigits } from '@/lib/format';
import { getSuraById } from '@/lib/data/suras';
import type { Quote } from '@/lib/quotes';

// Every device draws the same 4:5 image; the page only scales it. That keeps a shared
// ayah looking the same everywhere.
export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;

const PADDING = 86;
const TEXT_WIDTH = CARD_WIDTH - PADDING * 2;
const TEXT_HEIGHT = 960;
const LINE_HEIGHT = 1.5;
/** Keeps short ayahs from looking oversized; about 21px on a phone. */
const MAX_TEXT_SIZE = 64;
/** Below this the text is too small on a phone, so the ayah is skipped. */
const MIN_TEXT_SIZE = 56;
const SIZE_STEP = 4;

const FONT = '"LiAdorNoirrit", sans-serif';

const THEMES = [
  { background: '#0f5a46', text: '#f7f2e8', accent: '#e8cf87' },
  { background: '#7a3b22', text: '#fff3e6', accent: '#f3cd9c' },
  { background: '#17324d', text: '#eef4fa', accent: '#b9d3ea' },
  { background: '#fffdf8', text: '#0f2f2b', accent: '#80601a' }
];

export interface CardLayout {
  lines: string[];
  size: number;
}

/** Loads the card's font; a canvas silently uses a fallback font if it is not ready. */
export async function loadCardFont(): Promise<void> {
  const faces = await document.fonts.load(`${MAX_TEXT_SIZE}px ${FONT}`, 'আ');
  if (faces.length === 0) throw new Error('Card font did not load');
}

/** Splits on spaces, keeping loose punctuation such as " ;" with the word before it. */
function splitWords(text: string): string[] {
  const words: string[] = [];
  for (const word of text.split(' ')) {
    if (!word) continue;
    if (/^[;,:।!?’”'"-]+$/.test(word) && words.length > 0) words[words.length - 1] += ` ${word}`;
    else words.push(word);
  }
  return words;
}

/** Returns null when a single word is wider than the available width. */
function wrap(ctx: CanvasRenderingContext2D, words: string[], width: number): string[] | null {
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= width) {
      line = candidate;
      continue;
    }
    if (!line || ctx.measureText(word).width > width) return null;
    lines.push(line);
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}

/** Narrows the wrap width while the line count stays the same, so no line is left stubby. */
function wrapBalanced(ctx: CanvasRenderingContext2D, words: string[]): string[] | null {
  let best = wrap(ctx, words, TEXT_WIDTH);
  if (!best || best.length === 1) return best;
  const lineCount = best.length;
  let low = TEXT_WIDTH / 2;
  let high = TEXT_WIDTH;
  while (high - low > 8) {
    const middle = (low + high) / 2;
    const lines = wrap(ctx, words, middle);
    if (lines && lines.length === lineCount) {
      best = lines;
      high = middle;
    } else {
      low = middle;
    }
  }
  return best;
}

/** Picks the largest text that fits, or null for ayahs too long for the card. */
export function layoutCard(ctx: CanvasRenderingContext2D, quote: Quote): CardLayout | null {
  const words = splitWords(quote.bangla);
  for (let size = MAX_TEXT_SIZE; size >= MIN_TEXT_SIZE; size -= SIZE_STEP) {
    ctx.font = `${size}px ${FONT}`;
    const lines = wrapBalanced(ctx, words);
    if (lines && lines.length * size * LINE_HEIGHT <= TEXT_HEIGHT) return { lines, size };
  }
  return null;
}

export function quoteReference(quote: Quote): string {
  return `সূরা ${getSuraById(quote.suraId)?.nameBn ?? ''} · আয়াত ${toBnDigits(quote.ayah)}`;
}

/** Eight-pointed stars cropped by the top corners, clear of all text. */
function drawCornerStars(ctx: CanvasRenderingContext2D, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 3;
  for (const x of [0, CARD_WIDTH]) {
    for (const half of [80, 110, 140]) {
      ctx.save();
      ctx.translate(x, 0);
      ctx.strokeRect(-half, -half, half * 2, half * 2);
      ctx.rotate(Math.PI / 4);
      ctx.strokeRect(-half, -half, half * 2, half * 2);
      ctx.restore();
    }
  }
  ctx.restore();
}

export function drawCard(ctx: CanvasRenderingContext2D, quote: Quote, layout: CardLayout) {
  // Fixed per ayah, so a shared link always opens the same-looking card.
  const theme = THEMES[(quote.suraId + quote.ayah) % THEMES.length];
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  drawCornerStars(ctx, theme.accent);

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.accent;
  ctx.font = `40px ${FONT}`;
  ctx.fillText('কোরআনের বাণী', CARD_WIDTH / 2, 118);

  const { lines, size } = layout;
  const lineHeight = size * LINE_HEIGHT;
  const top = (CARD_HEIGHT - lines.length * lineHeight) / 2;
  ctx.fillStyle = theme.text;
  ctx.font = `${size}px ${FONT}`;
  lines.forEach((line, index) => {
    // The 0.32 centres Bangla letters vertically within their line.
    ctx.fillText(line, CARD_WIDTH / 2, top + lineHeight * (index + 0.5) + size * 0.32);
  });

  ctx.font = `38px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(quoteReference(quote), PADDING, CARD_HEIGHT - 76);
  ctx.textAlign = 'right';
  ctx.fillText('banglaquran.app', CARD_WIDTH - PADDING, CARD_HEIGHT - 76);
}
