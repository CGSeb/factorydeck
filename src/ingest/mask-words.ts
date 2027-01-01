import { quotedValueEnd } from './mask-values.ts';

/**
 * A quote as a shell or JSON reader meets it. `level` counts how many times it
 * is escaped (`"` is 0, `\"` is 1, `\\\"` is 2), `text` is how it is written.
 */
interface QuoteMark {
  start: number;
  end: number;
  level: number;
  text: string;
}

export interface SecretWord {
  end: number;
  innerStart: number;
  innerEnd: number;
  /** The quote to write back after the masked value, when it hid its own. */
  close: string;
  /** Whether an unpaired quote follows, so the value is not a plain reference. */
  stray: boolean;
}

const REOPENED_QUOTES = [`'"'"'`, `'\\''`];
const REOPENED_LEVEL = -1;
const MARK = /\\+|["'\n]/g;
const BACKSLASHES = /\\*/y;
const PLAIN_PIECE = /[^\s"'\\&;,)\]}<>|]+/y;
const LINE_END = /[\r\n\u2028\u2029]/;
const ONLY_OPENERS = /^[[({=]+\\*$/;
const ENCODED_SPACE = /[nrt]/;

function isQuote(character: string | undefined): boolean {
  return character === '"' || character === "'";
}

function escapeLevel(backslashes: number): number {
  let level = 0;
  for (let left = backslashes; left % 2 === 1; left = (left - 1) / 2) {
    level += 1;
  }
  return level;
}

function markBefore(text: string, quoteAt: number, run: number): QuoteMark {
  const level = escapeLevel(run);
  const start = quoteAt - (2 ** level - 1);
  const end = quoteAt + 1;
  return { start, end, level, text: text.slice(start, end) };
}

function runEnd(text: string, at: number): number {
  BACKSLASHES.lastIndex = at;
  return at + (BACKSLASHES.exec(text)?.[0].length ?? 0);
}

function reopenedQuote(text: string, at: number): QuoteMark | undefined {
  const found = REOPENED_QUOTES.find((quote) => text.startsWith(quote, at));
  if (found === undefined) return undefined;
  const end = at + found.length;
  return { start: at, end, level: REOPENED_LEVEL, text: found };
}

interface Stop {
  start: number;
  /** Absent at the end of a line or of the text. */
  mark?: QuoteMark;
}

function nextStop(text: string, from: number): Stop {
  MARK.lastIndex = from;
  for (;;) {
    const match = MARK.exec(text);
    if (match === null) return { start: text.length };
    const [found] = match;
    if (found === '\n') return { start: match.index };
    const quoteAt = isQuote(found) ? match.index : MARK.lastIndex;
    if (isQuote(text[quoteAt])) {
      const mark = markBefore(text, quoteAt, quoteAt - match.index);
      return { start: mark.start, mark };
    }
    if (found.length % 2 === 1) MARK.lastIndex += 1;
  }
}

/** Follows, from left to right, the quotes of a line that are still open. */
export class OpenQuotes {
  readonly #text: string;
  #at = 0;
  #open: string[];
  #next: Stop | undefined;

  constructor(text: string, open: readonly string[] = []) {
    this.#text = text;
    this.#open = [...open];
  }

  has(quote: string): boolean {
    return this.#open.includes(quote);
  }

  get nested(): boolean {
    return this.#open.length > 0;
  }

  advance(to: number): void {
    for (;;) {
      if (this.#next === undefined || this.#next.start < this.#at) {
        this.#next = nextStop(this.#text, this.#at);
      }
      const stop = this.#next;
      if (stop.start >= to) return;
      if (stop.mark === undefined) {
        this.#open = [];
        this.#at = stop.start + 1;
      } else {
        this.#toggle(stop.mark);
      }
    }
  }

  skip(to: number): void {
    this.#at = Math.max(this.#at, to);
  }

  #toggle(mark: QuoteMark): void {
    const reopened = this.has("'")
      ? reopenedQuote(this.#text, mark.start)
      : undefined;
    const { text, end } = reopened ?? mark;
    const index = this.#open.indexOf(text);
    if (index === -1) this.#open.push(text);
    else this.#open.length = index;
    this.#at = end;
  }
}

function markAt(
  text: string,
  at: number,
  reopened: boolean,
): QuoteMark | undefined {
  const whole = reopened ? reopenedQuote(text, at) : undefined;
  if (whole !== undefined) return whole;
  const quoteAt = runEnd(text, at);
  if (!isQuote(text[quoteAt])) return undefined;
  const mark = markBefore(text, quoteAt, quoteAt - at);
  return mark.start === at ? mark : undefined;
}

interface WordContext {
  quotes: OpenQuotes;
  /** Whether a piece holds a secret of its own, so it is not part of a word. */
  separate: (piece: string) => boolean;
}

interface Piece {
  end: number;
  closed: boolean;
}

function reopenedEnd(text: string, open: QuoteMark): Piece {
  const pattern = /['\n]/g;
  pattern.lastIndex = open.end;
  const stop = pattern.exec(text)?.index ?? text.length;
  const closed = text.startsWith(open.text, stop);
  return { end: closed ? stop + open.text.length : stop, closed };
}

function escapedEnd(text: string, open: QuoteMark): Piece {
  let from = open.end;
  for (;;) {
    const { start, mark } = nextStop(text, from);
    if (mark === undefined) return { end: start, closed: false };
    if (mark.text === open.text) return { end: mark.end, closed: true };
    if (mark.level < open.level && mark.text.at(-1) === open.text.at(-1)) {
      return { end: mark.start, closed: false };
    }
    from = mark.end;
  }
}

function pieceEnd(text: string, open: QuoteMark): Piece {
  if (open.level === REOPENED_LEVEL) return reopenedEnd(text, open);
  if (open.level > 0) return escapedEnd(text, open);
  const end = quotedValueEnd(text, open.start, open.text === '"' ? '"' : "'");
  const closed = end > open.end && text[end - 1] === open.text;
  return { end, closed };
}

function plainPieceEnd(text: string, at: number, nested: boolean): number {
  if (text[at] !== '\\') {
    PLAIN_PIECE.lastIndex = at;
    return at + (PLAIN_PIECE.exec(text)?.[0].length ?? 0);
  }
  const end = runEnd(text, at);
  const next = text[end];
  if (next === undefined || LINE_END.test(next)) return at;
  if (isQuote(next)) return markBefore(text, end, end - at).start;
  if (nested && ENCODED_SPACE.test(next)) return at;
  return (end - at) % 2 === 1 ? end + 1 : end;
}

function isStray(
  text: string,
  {
    mark,
    piece,
    quotes,
  }: { mark: QuoteMark; piece: Piece; quotes: OpenQuotes },
): boolean {
  if (piece.closed || piece.end > mark.end) return false;
  const next = text.charAt(piece.end);
  return !isQuote(next) || quotes.has(next);
}

function nextPiece(
  text: string,
  at: number,
  { quotes, level }: { quotes: OpenQuotes; level: number },
): { end: number; stray: boolean } {
  const nested = quotes.nested || level !== 0;
  const mark = markAt(text, at, quotes.has("'"));
  if (mark === undefined) {
    return { end: plainPieceEnd(text, at, nested), stray: false };
  }
  if (quotes.has(mark.text) || mark.level < level) {
    return { end: at, stray: false };
  }
  if (!nested && mark.level > 0) return { end: mark.end, stray: false };
  const piece = pieceEnd(text, mark);
  const stray = isStray(text, { mark, piece, quotes });
  return { end: stray ? at : piece.end, stray };
}

function wordEnd(
  text: string,
  from: number,
  { quotes, separate, level }: WordContext & { level: number },
): { end: number; stray: boolean } {
  let at = from;
  for (;;) {
    const { end, stray } = nextPiece(text, at, { quotes, level });
    if (end === at || separate(text.slice(at, end + 1))) {
      return { end: at, stray };
    }
    at = end;
  }
}

function quotedWord(
  text: string,
  open: QuoteMark,
  context: WordContext,
): SecretWord {
  const innerStart = open.end;
  const first = pieceEnd(text, open);
  const { end } = first;
  if (!first.closed) {
    return { end, innerStart, innerEnd: end, close: open.text, stray: false };
  }
  const word = context.quotes.has(open.text)
    ? { end, stray: false }
    : wordEnd(text, end, { ...context, level: Math.max(open.level, 0) });
  if (word.end > end) {
    return { ...word, innerStart, innerEnd: word.end, close: open.text };
  }
  const innerEnd = end - open.text.length;
  return { ...word, innerStart, innerEnd, close: '' };
}

/**
 * Reads the value at `at` as one shell word: quoted pieces that touch belong to
 * it, and a quote that closes one opened before the value ends it.
 */
export function secretWord(
  text: string,
  at: number,
  context: WordContext & { plainEnd: (at: number) => number },
): SecretWord {
  const { quotes, plainEnd } = context;
  quotes.advance(at);
  const open = markAt(text, at, true);
  if (open !== undefined) {
    const word = quotedWord(text, open, context);
    quotes.skip(word.end);
    return word;
  }
  let end = plainEnd(at);
  let stray = false;
  if (isQuote(text[end]) && !ONLY_OPENERS.test(text.slice(at, end))) {
    let run = 0;
    while (end - run > at && text[end - run - 1] === '\\') run += 1;
    const mark = markBefore(text, end, run);
    ({ end, stray } = wordEnd(text, mark.start, { ...context, level: 0 }));
  }
  quotes.skip(end);
  return { end, innerStart: at, innerEnd: end, close: '', stray };
}
