import { SECRET } from './mask-rules.ts';
import type { Span } from './mask-spans.ts';

const TOKEN_START = /["{}[\],]|[^\s"{}[\]:,]+/g;
const STRING_STOP = /["\\]/g;
const UNICODE_ESCAPE_LENGTH = 6;
const SHORT_ESCAPE_LENGTH = 2;

export interface JsonToken {
  start: number;
  token: string;
}

function stringEnd(json: string, from: number): number {
  STRING_STOP.lastIndex = from;
  for (;;) {
    const stop = STRING_STOP.exec(json);
    if (stop === null) return json.length;
    if (stop[0] === '"') return STRING_STOP.lastIndex;
    STRING_STOP.lastIndex += 1;
  }
}

export function forEachJsonToken(
  json: string,
  visit: (token: JsonToken) => void,
): void {
  let from = 0;
  for (;;) {
    TOKEN_START.lastIndex = from;
    const match = TOKEN_START.exec(json);
    if (match === null) return;
    const afterStart = TOKEN_START.lastIndex;
    const end = match[0] === '"' ? stringEnd(json, afterStart) : afterStart;
    from = end;
    visit({ start: match.index, token: json.slice(match.index, end) });
  }
}

export function decodedString(literal: string): string {
  return literal.includes('\\')
    ? String(JSON.parse(literal))
    : literal.slice(1, -1);
}

function encodedPositions(literal: string): (decoded: number) => number {
  let decodedAt = 0;
  let encodedAt = 1;
  let backslash = literal.indexOf('\\');
  return (decoded) => {
    while (backslash !== -1 && decodedAt + (backslash - encodedAt) < decoded) {
      decodedAt += backslash - encodedAt + 1;
      encodedAt =
        backslash +
        (literal[backslash + 1] === 'u'
          ? UNICODE_ESCAPE_LENGTH
          : SHORT_ESCAPE_LENGTH);
      backslash = literal.indexOf('\\', encodedAt);
    }
    encodedAt += decoded - decodedAt;
    decodedAt = decoded;
    return encodedAt;
  };
}

export function pushEncodedSpans(
  into: Span[],
  { start: offset, token }: JsonToken,
  spans: readonly Span[],
): void {
  const encodedAt = encodedPositions(token);
  for (const { start, end, text } of spans) {
    into.push({
      start: offset + encodedAt(start),
      end: offset + encodedAt(end),
      text: text === SECRET ? SECRET : JSON.stringify(text).slice(1, -1),
    });
  }
}
