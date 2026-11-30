import {
  applySpans,
  composeSpans,
  shiftSpans,
  type Span,
} from './mask-spans.ts';
import {
  escapedValueEnd,
  plainValueEnd,
  quotedValueEnd,
  type Scan,
} from './mask-values.ts';

export const SECRET = '[secret]';

const PEM_BEGIN = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g;
const PEM_END = /-----END [A-Z0-9 ]*PRIVATE KEY-----/g;

const TOKEN =
  /(?<![A-Za-z0-9_-])(?:(?:ghp_|gho_|ghu_|ghs_|ghr_|github_pat_|glpat-|sk-ant-|sk-|xoxb-|xoxp-)[A-Za-z0-9_-]{20}[A-Za-z0-9_-]*|AKIA[0-9A-Z]{16})/g;

const AUTH_SCHEME = /\b(Bearer|Basic)([ \t]+)[A-Za-z0-9._~+/=-]+/gi;

const URL_CREDENTIALS =
  /(?<![A-Za-z0-9+.-])([A-Za-z][A-Za-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/]*@/g;

const CURL_LINE = /\bcurl\b[^\n]*/g;
const CURL_USER =
  /(\s(?:-u[ \t]*|--user(?:[ \t]+|=)))("[^"\n:]*:[^"\n]*"|'[^'\n:]*:[^'\n]*'|[^\s:'"]+:[^\s'"]+)/g;
const CARRIED_CURL_USER =
  /((?:^|\s)(?:-u[ \t]*|--user(?:[ \t]+|=)))("[^"\n:]*:[^"\n]*"|'[^'\n:]*:[^'\n]*'|[^\s:'"]+:[^\s'"]+)/g;

const ASSIGNMENT =
  /(?:(?<![A-Za-z0-9_.-])(?:(["'])([A-Za-z0-9_][A-Za-z0-9_.-]*)\1|([A-Za-z0-9_][A-Za-z0-9_.-]*))|\\"([A-Za-z0-9_][A-Za-z0-9_.-]*)\\")[ \t]*[=:][ \t]*|(?<![A-Za-z0-9_.-])--([A-Za-z0-9][A-Za-z0-9_-]*)(?:[ \t]*=[ \t]*|[ \t]+)/g;
export const SECRET_NAME = /(?:token|secret|key)$|passw(?:or)?d/i;
const ESCAPED_QUOTE = '\\"';
const REFERENCE = /^\$(?:[A-Za-z_][A-Za-z0-9_]*|\{[^}\s]*\})$/;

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

function credentialSpans(pattern: RegExp, text: string): Span[] {
  return matchSpans(pattern, text, (match) => {
    const [whole, flag = '', credentials = ''] = match;
    const quotes = credentials[0] === '"' || credentials[0] === "'" ? 1 : 0;
    return secretSpan(
      match.index + flag.length + quotes,
      match.index + whole.length - quotes,
    );
  });
}

function curlSpans(text: string, afterCurl: boolean): Span[] {
  if (afterCurl) return credentialSpans(CARRIED_CURL_USER, text);
  const spans: Span[] = [];
  for (const { 0: line, index } of text.matchAll(CURL_LINE)) {
    shiftSpans(spans, credentialSpans(CURL_USER, line), index);
  }
  return spans;
}

export function keptValue(value: string): boolean {
  return value === '' || value === SECRET || REFERENCE.test(value);
}

function enclosedSpans(
  text: string,
  { at, end, quote }: { at: number; end: number; quote: string },
): Span[] {
  const value = text.slice(at, end);
  const closed = value.length > quote.length && value.endsWith(quote);
  const innerStart = at + quote.length;
  const innerEnd = closed ? end - quote.length : end;
  if (keptValue(text.slice(innerStart, innerEnd))) return [];
  const spans = [secretSpan(innerStart, innerEnd)];
  if (!closed) spans.push({ start: end, end, text: quote });
  return spans;
}

function valueSpans(
  text: string,
  at: number,
  scan: Scan,
): { end: number; spans: Span[] } {
  if (text.startsWith(ESCAPED_QUOTE, at)) {
    const end = escapedValueEnd(text, at);
    return {
      end,
      spans: enclosedSpans(text, { at, end, quote: ESCAPED_QUOTE }),
    };
  }
  const quote = text[at];
  if (quote === '"' || quote === "'") {
    const end = quotedValueEnd(text, at, quote);
    return { end, spans: enclosedSpans(text, { at, end, quote }) };
  }
  const end = plainValueEnd(text, at, scan);
  const kept = keptValue(text.slice(at, end));
  return { end, spans: kept ? [] : [secretSpan(at, end)] };
}

function nextSecretValue(text: string): number | undefined {
  for (;;) {
    const match = ASSIGNMENT.exec(text);
    if (match === null) return undefined;
    const name = match[2] ?? match[3] ?? match[4] ?? match[5] ?? '';
    if (SECRET_NAME.test(name)) return ASSIGNMENT.lastIndex;
  }
}

function assignmentSpans(text: string): Span[] {
  const spans: Span[] = [];
  const scan: Scan = { referenceStop: -1 };
  ASSIGNMENT.lastIndex = 0;
  for (;;) {
    const valueAt = nextSecretValue(text);
    if (valueAt === undefined) return spans;
    const value = valueSpans(text, valueAt, scan);
    shiftSpans(spans, value.spans, 0);
    ASSIGNMENT.lastIndex = Math.max(value.end, valueAt);
  }
}

export function lineSpans(line: string, afterCurl = false): Span[] {
  if (line === '') return [];
  let text = line;
  let spans: Span[] = [];
  for (const rule of [
    tokenSpans,
    authSpans,
    urlSpans,
    (masked: string) => curlSpans(masked, afterCurl),
    assignmentSpans,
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

const CUT_CURL_USER =
  /(?:^|\s)(?:-u[ \t]*|--user(?:[ \t]+|=))(?:\\+["'](?=[^\s'"]*:)|["'][^\s:'"]*["'](?=:)|[^\s:'"]+:[^\s'"]*(?=["']))/;
const OPEN_AUTH_SCHEME = /\b(?:Bearer|Basic)[ \t]*$/i;
const OPEN_CURL_USER = /(?:^|\s)(?:-u|--user=?)[ \t]*["']?(?:[^\s:'"]+:)?$/;
const OPEN_URL_PASSWORD =
  /(?<![A-Za-z0-9+.-])[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s/@:]+:$/;
const TRAILING_FLAG = /(?<![A-Za-z0-9_.-])--([A-Za-z0-9][A-Za-z0-9_-]*)$/;
const OPENING_QUOTES = new Set(['', '"', "'", '\\"']);

function endsAtSecretAssignment(text: string): boolean {
  ASSIGNMENT.lastIndex = 0;
  for (;;) {
    const valueAt = nextSecretValue(text);
    if (valueAt === undefined) return false;
    const rest = text.slice(valueAt, valueAt + 3);
    if (OPENING_QUOTES.has(rest)) return true;
  }
}

function bareQuoteInEscapedValue(text: string): number | undefined {
  ASSIGNMENT.lastIndex = 0;
  for (;;) {
    const valueAt = nextSecretValue(text);
    if (valueAt === undefined) return undefined;
    if (!text.startsWith(ESCAPED_QUOTE, valueAt)) continue;
    const end = escapedValueEnd(text, valueAt);
    if (text[end] === '"') return end;
    ASSIGNMENT.lastIndex = end;
  }
}

function quoteInCurlUser(text: string): number | undefined {
  const match = CUT_CURL_USER.exec(text);
  return match === null ? undefined : match.index + match[0].length;
}

export function jsonLineSpans(line: string, afterCurl: boolean): Span[] {
  const spans = lineSpans(line, afterCurl);
  const cuts = [
    bareQuoteInEscapedValue(line),
    afterCurl ? quoteInCurlUser(line) : undefined,
  ].filter((cut) => cut !== undefined);
  const quote = cuts.length === 0 ? undefined : Math.min(...cuts);
  if (quote === undefined) return spans;
  const across = spans.find(({ start, end }) => start < quote && end > quote);
  const from = across?.start ?? quote;
  return [
    ...spans.filter(({ end }) => end <= from),
    secretSpan(from, line.length),
  ];
}

export function opensSecretValue(text: string, curl: boolean): boolean {
  return (
    SECRET_NAME.test(TRAILING_FLAG.exec(text)?.[1] ?? '') ||
    OPEN_AUTH_SCHEME.test(text) ||
    OPEN_URL_PASSWORD.test(text) ||
    (curl && OPEN_CURL_USER.test(text)) ||
    endsAtSecretAssignment(text)
  );
}
