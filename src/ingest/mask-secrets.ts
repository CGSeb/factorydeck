import {
  decodedString,
  forEachJsonToken,
  type JsonToken,
  pushEncodedSpans,
} from './json-strings.ts';
import { jsonLineSpans, opensSecretValue } from './mask-cuts.ts';
import {
  lineSpans,
  pemSpans,
  SECRET,
  SECRET_NAME,
  secretSpan,
  textSpans,
} from './mask-rules.ts';
import {
  applySpans,
  composeSpans,
  shiftSpans,
  applyUnion,
  type Span,
} from './mask-spans.ts';

export { SECRET } from './mask-rules.ts';

const CURL_IN_JSON = /curl(?![A-Za-z0-9_])/;
const LINE_END = /[\r\n]/;
const NAME_CHARACTER = /[A-Za-z0-9]/;
const VARIABLE_REFERENCE =
  /^\$(?:[A-Za-z_][A-Za-z0-9_]*|\{[A-Za-z_][A-Za-z0-9_]*\})$/;
const JSON_BACKSLASH_OR_LINE_END = /\\[\\nr]/g;
const ESCAPED_BACKSLASH = '\\\\';
const BACKSLASHES_ONLY = /^\\*$/;
const SECRET_SCALAR = JSON.stringify(SECRET);

export function maskSecrets(text: string): string {
  return applySpans(text, textSpans(text));
}

function jsonStringSpans(value: string, curl: boolean): Span[] {
  const pem = pemSpans(value).spans;
  const text = applySpans(value, pem);
  const found: Span[] = [];
  let from = 0;
  for (const line of text.split(LINE_END)) {
    shiftSpans(found, jsonLineSpans(line, curl), from);
    from += line.length + 1;
  }
  return composeSpans(text, pem, found);
}

function namesSecret(key: string): boolean {
  let end = key.length;
  while (end > 0 && !NAME_CHARACTER.test(key.charAt(end - 1))) end -= 1;
  return SECRET_NAME.test(key.slice(0, end));
}

function keptField(value: string): boolean {
  return value === '' || value === SECRET || VARIABLE_REFERENCE.test(value);
}

interface Frame {
  array: boolean;
  secret: boolean;
}

interface Walk {
  curl: boolean;
  frames: Frame[];
  spans: Span[];
  atKey: boolean;
  secret: boolean;
  opened: boolean;
}

function takeSecret(walk: Walk): boolean {
  const secret = walk.secret || walk.opened;
  walk.opened = false;
  return secret;
}

function openContainer(walk: Walk, array: boolean): void {
  walk.secret = takeSecret(walk);
  walk.atKey = !array;
  walk.frames.push({ array, secret: walk.secret });
}

function nextItem(walk: Walk): void {
  const frame = walk.frames.at(-1);
  if (frame === undefined) return;
  walk.atKey = !frame.array;
  walk.secret = frame.secret;
}

function maskKey(walk: Walk, token: JsonToken, key: string): void {
  const inSecret = walk.frames.at(-1)?.secret === true;
  walk.atKey = false;
  walk.secret =
    inSecret || namesSecret(key) || opensSecretValue(key, walk.curl);
  const spans =
    inSecret && !keptField(key)
      ? [secretSpan(0, key.length)]
      : jsonStringSpans(key, walk.curl);
  pushEncodedSpans(walk.spans, token, spans);
}

function maskStringValue(walk: Walk, token: JsonToken, value: string): void {
  const spans =
    takeSecret(walk) && !keptField(value)
      ? [secretSpan(0, value.length)]
      : jsonStringSpans(value, walk.curl);
  walk.opened = opensSecretValue(value, walk.curl);
  pushEncodedSpans(walk.spans, token, spans);
}

function maskJsonToken(walk: Walk, token: JsonToken): void {
  const { start } = token;
  const text = token.token;
  if (text === '{' || text === '[') {
    openContainer(walk, text === '[');
  } else if (text === '}' || text === ']') {
    walk.frames.pop();
    walk.atKey = false;
  } else if (text === ',') {
    nextItem(walk);
  } else if (text.startsWith('"')) {
    const value = decodedString(text);
    if (walk.atKey) maskKey(walk, token, value);
    else maskStringValue(walk, token, value);
  } else if (takeSecret(walk)) {
    const end = start + text.length;
    walk.spans.push({ start, end, text: SECRET_SCALAR });
  }
}

function jsonSpans(json: string): Span[] {
  const walk: Walk = {
    curl: CURL_IN_JSON.test(json),
    frames: [],
    spans: [],
    atKey: false,
    secret: false,
    opened: false,
  };
  forEachJsonToken(json, (token) => {
    maskJsonToken(walk, token);
  });
  return walk.spans;
}

function encodedLineSpans(json: string): Span[] {
  const spans: Span[] = [];
  let from = 0;
  let open: string[] = [];
  for (const { 0: escape, index } of json.matchAll(
    JSON_BACKSLASH_OR_LINE_END,
  )) {
    if (escape === ESCAPED_BACKSLASH) continue;
    shiftSpans(spans, lineSpans(json.slice(from, index), { open }), from);
    from = index + escape.length;
    open = ['"'];
  }
  shiftSpans(spans, lineSpans(json.slice(from), { open }), from);
  return spans;
}

function backslashesBefore(text: string, at: number): number {
  let from = at;
  while (text[from - 1] === '\\') from -= 1;
  return at - from;
}

function hiddenInEncodedText(json: string): Span[] {
  const pem = pemSpans(json).spans;
  const masked = applySpans(json, pem);
  const spans: Span[] = [];
  for (const { start, end } of composeSpans(
    masked,
    pem,
    encodedLineSpans(masked),
  )) {
    if (BACKSLASHES_ONLY.test(json.slice(start, end))) continue;
    spans.push(
      secretSpan(
        start - (backslashesBefore(json, start) % 2),
        end - (backslashesBefore(json, end) % 2),
      ),
    );
  }
  return spans;
}

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

export function maskCompactJsonSecrets(json: string): string {
  const written = isJson(json) ? jsonSpans(json) : textSpans(json);
  const hidden = hiddenInEncodedText(json);
  return applyUnion(json, written, hidden, SECRET);
}
