import {
  applySpans,
  composeSpans,
  shiftSpans,
  type Span,
} from './mask-spans.ts';
import { plainValueEnd, type Scan } from './mask-values.ts';
import { OpenQuotes, secretWord, type SecretWord } from './mask-words.ts';

export const SECRET = '[secret]';

const PEM_BEGIN = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g;
const PEM_END = /-----END [A-Z0-9 ]*PRIVATE KEY-----/g;

const TOKEN =
  /(?<![A-Za-z0-9_-])(?:(?:ghp_|gho_|ghu_|ghs_|ghr_|github_pat_|glpat-|sk-ant-|sk-|xoxb-|xoxp-|fdr_)[A-Za-z0-9_-]{20}[A-Za-z0-9_-]*|AKIA[0-9A-Z]{16})/g;

const AUTH_SCHEME = /\b(Bearer|Basic)([ \t]+)[A-Za-z0-9._~+/=-]+/gi;

const URL_CREDENTIALS =
  /(?<![A-Za-z0-9+.-])([A-Za-z][A-Za-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/]*@/g;

const CURL_LINE = /\bcurl\b[^\n]*/g;
const CURL_FLAG = /\s(?:-u[ \t]*|--user(?:[ \t]+|=))/g;
const CARRIED_CURL_FLAG = /(?:^|\s)(?:-u[ \t]*|--user(?:[ \t]+|=))/g;
const CURL_WORD = /[^\s'"]*/y;

export const ASSIGNMENT =
  /(?:(?<![A-Za-z0-9_.-])(?:(["'])([A-Za-z0-9_][A-Za-z0-9_.-]*)\1|([A-Za-z0-9_][A-Za-z0-9_.-]*))|\\"([A-Za-z0-9_][A-Za-z0-9_.-]*)\\")[ \t]*[=:][ \t]*|(?<![A-Za-z0-9_.-])--([A-Za-z0-9][A-Za-z0-9_-]*)(?:[ \t]*=[ \t]*|[ \t]+)/g;
export const SECRET_NAME = /(?:token|secret|key)$|passw(?:or)?d/i;
export const ESCAPED_QUOTE = '\\"';
const REFERENCE = /^\$(?:[A-Za-z_][A-Za-z0-9_]*|\{[^}\s]*\})$/;

export interface LineContext {
  /** Whether a curl command came before this line. */
  afterCurl?: boolean;
  /** The quotes opened before this line and not closed yet. */
  open?: readonly string[];
}

export function secretSpan(start: number, end: number): Span {
  return { start, end, text: SECRET };
}

function matchSpans(
  pattern: RegExp,
  text: string,
  spanOf: (match: RegExpExecArray) => Span,
): Span[] {
  const spans: Span[] = [];
  pattern.lastIndex = 0;
  for (;;) {
    const match = pattern.exec(text);
    if (match === null) return spans;
    spans.push(spanOf(match));
  }
}

export function pemSpans(text: string): { spans: Span[]; open: boolean } {
  const spans: Span[] = [];
  PEM_BEGIN.lastIndex = 0;
  for (;;) {
    const begin = PEM_BEGIN.exec(text);
    if (begin === null) return { spans, open: false };
    PEM_END.lastIndex = PEM_BEGIN.lastIndex;
    const end = PEM_END.exec(text);
    spans.push(secretSpan(begin.index, end ? PEM_END.lastIndex : text.length));
    if (end === null) return { spans, open: true };
    PEM_BEGIN.lastIndex = PEM_END.lastIndex;
  }
}

function tokenSpans(text: string): Span[] {
  return matchSpans(TOKEN, text, (match) =>
    secretSpan(match.index, match.index + match[0].length),
  );
}

function authSpans(text: string): Span[] {
  return matchSpans(AUTH_SCHEME, text, (match) => {
    const [whole, scheme = '', gap = ''] = match;
    return secretSpan(
      match.index + scheme.length + gap.length,
      match.index + whole.length,
    );
  });
}

function urlSpans(text: string): Span[] {
  return matchSpans(URL_CREDENTIALS, text, (match) => {
    const [whole, scheme = ''] = match;
    return secretSpan(
      match.index + scheme.length,
      match.index + whole.length - 1,
    );
  });
}

function wordSpans(word: SecretWord): Span[] {
  const { end, innerStart, innerEnd, close } = word;
  const spans = [secretSpan(innerStart, innerEnd)];
  if (close !== '') spans.push({ start: end, end, text: close });
  return spans;
}

function curlWordEnd(text: string, at: number): number {
  CURL_WORD.lastIndex = at;
  return at + (CURL_WORD.exec(text)?.[0].length ?? 0);
}

function holdsPassword(text: string, at: number, word: SecretWord): boolean {
  const user = text.slice(word.innerStart, word.innerEnd);
  const colon = user.indexOf(':');
  if (word.innerStart > at) return colon !== -1;
  return colon > 0 && colon < user.length - 1;
}

function credentialSpans(
  flag: RegExp,
  text: string,
  { from, to, quotes }: { from: number; to: number; quotes: OpenQuotes },
): Span[] {
  const spans: Span[] = [];
  const plainEnd = (at: number) => curlWordEnd(text, at);
  const separate = () => false;
  flag.lastIndex = from;
  for (;;) {
    const match = flag.exec(text);
    if (match === null || match.index >= to) return spans;
    const at = flag.lastIndex;
    const word = secretWord(text, at, { quotes, separate, plainEnd });
    if (holdsPassword(text, at, word)) {
      shiftSpans(spans, wordSpans(word), 0);
      flag.lastIndex = word.end;
    } else {
      // The word may itself be a flag: `-u` without a value, then `--user`.
      flag.lastIndex = word.innerStart > at ? word.end : at - 1;
    }
  }
}

function curlSpans(text: string, { afterCurl, open }: LineContext): Span[] {
  const quotes = new OpenQuotes(text, open);
  if (afterCurl) {
    const to = text.length;
    return credentialSpans(CARRIED_CURL_FLAG, text, { from: 0, to, quotes });
  }
  const spans: Span[] = [];
  for (const { 0: line, index } of text.matchAll(CURL_LINE)) {
    const to = index + line.length;
    const found = credentialSpans(CURL_FLAG, text, { from: index, to, quotes });
    shiftSpans(spans, found, 0);
  }
  return spans;
}

export function keptValue(value: string): boolean {
  return value === '' || value === SECRET || REFERENCE.test(value);
}

export function nextSecretValue(text: string): number | undefined {
  for (;;) {
    const match = ASSIGNMENT.exec(text);
    if (match === null) return undefined;
    const name = match[2] ?? match[3] ?? match[4] ?? match[5] ?? '';
    if (SECRET_NAME.test(name)) return ASSIGNMENT.lastIndex;
  }
}

function holdsSecretValue(piece: string): boolean {
  const { lastIndex } = ASSIGNMENT;
  ASSIGNMENT.lastIndex = 0;
  const found = nextSecretValue(piece) !== undefined;
  ASSIGNMENT.lastIndex = lastIndex;
  return found;
}

function assignmentSpans(text: string, { open }: LineContext): Span[] {
  const spans: Span[] = [];
  const scan: Scan = { referenceStop: -1 };
  const quotes = new OpenQuotes(text, open);
  const plainEnd = (at: number) => plainValueEnd(text, at, scan);
  ASSIGNMENT.lastIndex = 0;
  for (;;) {
    const valueAt = nextSecretValue(text);
    if (valueAt === undefined) return spans;
    const word = secretWord(text, valueAt, {
      quotes,
      separate: holdsSecretValue,
      plainEnd,
    });
    const value = text.slice(word.innerStart, word.innerEnd);
    const kept = value === '' || (keptValue(value) && !word.stray);
    if (!kept) shiftSpans(spans, wordSpans(word), 0);
    ASSIGNMENT.lastIndex = Math.max(word.end, valueAt);
  }
}

export function lineSpans(line: string, context: LineContext = {}): Span[] {
  if (line === '') return [];
  let text = line;
  let spans: Span[] = [];
  for (const rule of [
    tokenSpans,
    authSpans,
    urlSpans,
    (masked: string) => curlSpans(masked, context),
    (masked: string) => assignmentSpans(masked, context),
  ]) {
    const found = rule(text);
    if (found.length === 0) continue;
    spans = composeSpans(text, spans, found);
    text = applySpans(text, found);
  }
  return spans;
}

export function textSpans(text: string): Span[] {
  const pem = pemSpans(text).spans;
  const masked = applySpans(text, pem);
  return composeSpans(masked, pem, lineSpans(masked));
}
