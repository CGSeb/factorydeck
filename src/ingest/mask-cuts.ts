import {
  ASSIGNMENT,
  ESCAPED_QUOTE,
  lineSpans,
  nextSecretValue,
  SECRET_NAME,
  secretSpan,
} from './mask-rules.ts';
import type { Span } from './mask-spans.ts';
import { escapedValueEnd, quotedValueEnd } from './mask-values.ts';

const VALUE_DELIMITER = /^[\s,;)\]}<>&|]?$/;
const PREFIXED_QUOTE = /(?:\\+|\$|@|u8|[A-Za-z]{1,2})(?=["'])/y;
const CURL_FLAG = /(?<!\S)(?:-u[ \t]*|--user(?:[ \t]+|=))/g;
const UNQUOTED_WORD = /[^\s'"]*/y;
const OPEN_AUTH_SCHEME = /\b(?:Bearer|Basic)[ \t]*$/i;
const OPEN_CURL_USER =
  /(?<!\S)(?:-u|--user=?)[ \t]*(?:\$?\\*["'])?(?:[^\s:'"]+:)?$/;
const OPEN_URL_PASSWORD =
  /(?<![A-Za-z0-9+.-])[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s/@:]+:$/;
const TRAILING_FLAG = /(?<![A-Za-z0-9_.-])--([A-Za-z0-9][A-Za-z0-9_-]*)$/;
const OPENING_QUOTE = /(?:(?:\$|@|u8|[A-Za-z]{1,2})?\\*["'])?$/y;

function endsValue(line: string, at: number): boolean {
  return VALUE_DELIMITER.test(line.charAt(at));
}

function endsAtItsQuote(
  line: string,
  at: number,
  { end, quote }: { end: number; quote: string },
): boolean {
  const closed =
    end - at > quote.length && line.startsWith(quote, end - quote.length);
  if (!closed) return end === line.length;
  const escaped =
    quote === ESCAPED_QUOTE && line[end - quote.length - 1] === '\\';
  return !escaped && endsValue(line, end);
}

function quotedValueCut(
  line: string,
  at: number,
): { end: number; cut: number | undefined } | undefined {
  const quote = line.startsWith(ESCAPED_QUOTE, at) ? ESCAPED_QUOTE : line[at];
  if (quote !== ESCAPED_QUOTE && quote !== '"' && quote !== "'") {
    return undefined;
  }
  const end =
    quote === ESCAPED_QUOTE
      ? escapedValueEnd(line, at)
      : quotedValueEnd(line, at, quote);
  if (endsAtItsQuote(line, at, { end, quote })) {
    return { end, cut: undefined };
  }
  return { end, cut: at + quote.length };
}

function assignmentCut(line: string): number | undefined {
  ASSIGNMENT.lastIndex = 0;
  for (;;) {
    const valueAt = nextSecretValue(line);
    if (valueAt === undefined) return undefined;
    const quoted = quotedValueCut(line, valueAt);
    if (quoted === undefined) {
      PREFIXED_QUOTE.lastIndex = valueAt;
      if (PREFIXED_QUOTE.test(line)) return valueAt;
      continue;
    }
    if (quoted.cut !== undefined) return quoted.cut;
    ASSIGNMENT.lastIndex = quoted.end;
  }
}

function isCleanCurlUser(line: string, at: number): boolean {
  const first = line.charAt(at);
  if (first === '"' || first === "'") {
    const close = line.indexOf(first, at + 1);
    return (
      close !== -1 &&
      line[close - 1] !== '\\' &&
      endsValue(line, close + 1) &&
      line.slice(at + 1, close).includes(':')
    );
  }
  UNQUOTED_WORD.lastIndex = at;
  const end = at + (UNQUOTED_WORD.exec(line)?.[0].length ?? 0);
  const next = line.charAt(end);
  if (next === '"' || next === "'") return false;
  return !(end > at && line[end - 1] === '\\' && next !== '');
}

function curlUserCut(line: string): number | undefined {
  const lastColon = line.lastIndexOf(':');
  CURL_FLAG.lastIndex = 0;
  while (CURL_FLAG.exec(line) !== null) {
    const at = CURL_FLAG.lastIndex;
    if (at > lastColon) return undefined;
    if (!isCleanCurlUser(line, at)) return at;
  }
  return undefined;
}

export function jsonLineSpans(line: string, curl: boolean): Span[] {
  const spans = lineSpans(line, { afterCurl: curl });
  const cuts = [
    assignmentCut(line),
    curl ? curlUserCut(line) : undefined,
  ].filter((cut) => cut !== undefined);
  if (cuts.length === 0) return spans;
  const cut = Math.min(...cuts);
  const across = spans.find(({ start, end }) => start < cut && end > cut);
  const from = across?.start ?? cut;
  return [
    ...spans.filter(({ end }) => end <= from),
    secretSpan(from, line.length),
  ];
}

function endsAtSecretAssignment(text: string): boolean {
  ASSIGNMENT.lastIndex = 0;
  for (;;) {
    const valueAt = nextSecretValue(text);
    if (valueAt === undefined) return false;
    OPENING_QUOTE.lastIndex = valueAt;
    if (OPENING_QUOTE.test(text)) return true;
  }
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
