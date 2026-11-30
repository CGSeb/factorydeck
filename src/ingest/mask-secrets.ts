export const SECRET = '[secret]';

const PEM_BEGIN = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g;
const PEM_END = /-----END [A-Z0-9 ]*PRIVATE KEY-----/g;

const TOKEN =
  /(?<![A-Za-z0-9_-])(?:(?:ghp_|gho_|ghu_|ghs_|ghr_|github_pat_|glpat-|sk-ant-|sk-|xoxb-|xoxp-)[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16})/g;

const AUTH_SCHEME = /\b(Bearer|Basic)([ \t]+)[A-Za-z0-9._~+/=-]+/gi;

const URL_CREDENTIALS =
  /(?<![A-Za-z0-9+.-])([A-Za-z][A-Za-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/]*@/g;

const CURL_WORD = /\bcurl\b/;
const CURL_LINE = /\bcurl\b[^\n]*/g;
const CURL_USER =
  /(\s(?:-u[ \t]*|--user(?:[ \t]+|=)))("[^"\n:]*:[^"\n]*"|'[^'\n:]*:[^'\n]*'|[^\s:'"]+:[^\s'"]+)/g;

const ASSIGNMENT =
  /(?:(?<![A-Za-z0-9_.-])(?:(["'])([A-Za-z0-9_][A-Za-z0-9_.-]*)\1|([A-Za-z0-9_][A-Za-z0-9_.-]*))|\\"([A-Za-z0-9_][A-Za-z0-9_.-]*)\\")[ \t]*[=:][ \t]*|(?<![A-Za-z0-9_.-])--([A-Za-z0-9][A-Za-z0-9_-]*)(?:[ \t]*=[ \t]*|[ \t]+)/g;
const SECRET_NAME = /(?:token|secret|key)$|passw(?:or)?d/i;
const QUOTED_VALUE = {
  '"': /"(?:[^"\\\n]|\\.)*"?/y,
  "'": /'(?:[^'\\\n]|\\.)*'?/y,
};
const ESCAPED_QUOTE = '\\"';
const LINE_END = /([\r\n])/;
const JSON_TOKEN = /["{}[\],]|[^\s"{}[\]:,]+/g;
const JSON_STRING_STOP = /["\\]/g;
const SECRET_FLAG = /^--[A-Za-z0-9][A-Za-z0-9_-]*$/;
const ESCAPED_VALUE = /\\"(?:[^"\\\n]|\\[^"])*(?:\\")?/y;
const PLAIN_VALUE = /[^\s"'&;,}]*/y;
const REFERENCE_STOP = /[}\s]/g;
const REFERENCE = /^\$(?:[A-Za-z_][A-Za-z0-9_]*|\{[^}\s]*\})$/;

interface PemMasked {
  text: string;
  open: boolean;
}

function maskPem(text: string): PemMasked {
  let result = '';
  let from = 0;
  PEM_BEGIN.lastIndex = 0;
  for (;;) {
    const begin = PEM_BEGIN.exec(text);
    if (begin === null) {
      return { text: result + text.slice(from), open: false };
    }
    PEM_END.lastIndex = PEM_BEGIN.lastIndex;
    const end = PEM_END.exec(text);
    result += text.slice(from, begin.index) + SECRET;
    if (end === null) return { text: result, open: true };
    from = PEM_END.lastIndex;
    PEM_BEGIN.lastIndex = from;
  }
}

function maskOpenPem(text: string): PemMasked {
  PEM_END.lastIndex = 0;
  if (PEM_END.exec(text) === null) return { text: SECRET, open: true };
  const rest = maskPem(text.slice(PEM_END.lastIndex));
  return { text: SECRET + rest.text, open: rest.open };
}

function maskCredentials(text: string): string {
  return text.replaceAll(
    CURL_USER,
    (_match, flag: string, credentials: string) => {
      const quote =
        credentials[0] === '"' || credentials[0] === "'" ? credentials[0] : '';
      return `${flag}${quote}${SECRET}${quote}`;
    },
  );
}

function maskCurlUser(text: string, afterCurl: boolean): string {
  return afterCurl
    ? maskCredentials(text)
    : text.replaceAll(CURL_LINE, maskCredentials);
}

function keptValue(value: string): boolean {
  return value === '' || value === SECRET || REFERENCE.test(value);
}

function escapedValue(text: string, at: number): { end: number; text: string } {
  ESCAPED_VALUE.lastIndex = at;
  const value = ESCAPED_VALUE.exec(text)?.[0] ?? ESCAPED_QUOTE;
  const closed = value.length > 2 && value.endsWith(ESCAPED_QUOTE);
  const inner = value.slice(2, closed ? -2 : undefined);
  return {
    end: at + value.length,
    text: keptValue(inner)
      ? value
      : `${ESCAPED_QUOTE}${SECRET}${ESCAPED_QUOTE}`,
  };
}

interface Scan {
  referenceStop: number;
}

// The stop found for an earlier value is reused: searching again from each value is quadratic.
function plainValue(text: string, at: number, scan: Scan): string {
  if (text.startsWith('${', at)) {
    if (scan.referenceStop < at + 2) {
      REFERENCE_STOP.lastIndex = at + 2;
      scan.referenceStop = REFERENCE_STOP.exec(text)?.index ?? text.length;
    }
    if (text[scan.referenceStop] === '}') {
      return text.slice(at, scan.referenceStop + 1);
    }
  }
  PLAIN_VALUE.lastIndex = at;
  return PLAIN_VALUE.exec(text)?.[0] ?? '';
}

function maskedValue(
  text: string,
  at: number,
  scan: Scan,
): { end: number; text: string } {
  if (text.startsWith(ESCAPED_QUOTE, at)) return escapedValue(text, at);
  const quote = text[at];
  if (quote === '"' || quote === "'") {
    const pattern = QUOTED_VALUE[quote];
    pattern.lastIndex = at;
    const value = pattern.exec(text)?.[0] ?? quote;
    const inner = value.slice(
      1,
      value.length > 1 && value.endsWith(quote) ? -1 : undefined,
    );
    return {
      end: at + value.length,
      text: keptValue(inner) ? value : `${quote}${SECRET}${quote}`,
    };
  }
  const value = plainValue(text, at, scan);
  return { end: at + value.length, text: keptValue(value) ? value : SECRET };
}

function maskAssignments(text: string): string {
  let result = '';
  let from = 0;
  const scan: Scan = { referenceStop: -1 };
  ASSIGNMENT.lastIndex = 0;
  for (;;) {
    const match = ASSIGNMENT.exec(text);
    if (match === null) return result + text.slice(from);
    const name = match[2] ?? match[3] ?? match[4] ?? match[5] ?? '';
    if (!SECRET_NAME.test(name)) continue;
    const valueAt = ASSIGNMENT.lastIndex;
    const value = maskedValue(text, valueAt, scan);
    result += text.slice(from, valueAt) + value.text;
    from = value.end;
    ASSIGNMENT.lastIndex = Math.max(value.end, valueAt);
  }
}

function maskLine(text: string, afterCurl = false): string {
  if (text === '') return '';
  const tokens = text.replaceAll(TOKEN, SECRET);
  const auth = tokens.replaceAll(AUTH_SCHEME, `$1$2${SECRET}`);
  const urls = auth.replaceAll(URL_CREDENTIALS, `$1${SECRET}@`);
  return maskAssignments(maskCurlUser(urls, afterCurl));
}

export function maskSecrets(text: string): string {
  return maskLine(maskPem(text).text);
}

interface Carried {
  pem: boolean;
  curl: boolean;
}

function maskJsonString(value: string, carried: Carried): string {
  const pem = carried.pem ? maskOpenPem(value) : maskPem(value);
  const parts = pem.text.split(LINE_END);
  const masked = parts.map((part, index) =>
    maskLine(part, index === 0 && carried.curl),
  );
  carried.pem = pem.open;
  carried.curl =
    (parts.length === 1 && carried.curl) || CURL_WORD.test(parts.at(-1) ?? '');
  return masked.join('');
}

function jsonStringEnd(json: string, from: number): number {
  JSON_STRING_STOP.lastIndex = from;
  for (;;) {
    const stop = JSON_STRING_STOP.exec(json);
    if (stop === null) return json.length;
    if (stop[0] === '"') return JSON_STRING_STOP.lastIndex;
    JSON_STRING_STOP.lastIndex += 1;
  }
}

function replaceJsonTokens(
  json: string,
  replace: (token: string) => string,
): string {
  let result = '';
  let from = 0;
  JSON_TOKEN.lastIndex = 0;
  for (;;) {
    const match = JSON_TOKEN.exec(json);
    if (match === null) return result + json.slice(from);
    const end =
      match[0] === '"'
        ? jsonStringEnd(json, JSON_TOKEN.lastIndex)
        : JSON_TOKEN.lastIndex;
    result +=
      json.slice(from, match.index) + replace(json.slice(match.index, end));
    from = end;
    JSON_TOKEN.lastIndex = end;
  }
}

interface Frame {
  array: boolean;
  secret: boolean;
  afterFlag: boolean;
}

interface Walk extends Carried {
  frames: Frame[];
  atKey: boolean;
  secret: boolean;
}

function openContainer(walk: Walk, array: boolean): void {
  walk.secret &&= array;
  walk.atKey = !array;
  walk.frames.push({ array, secret: walk.secret, afterFlag: false });
}

function nextItem(walk: Walk): void {
  const frame = walk.frames.at(-1);
  if (frame === undefined) return;
  walk.atKey = !frame.array;
  walk.secret = frame.secret || frame.afterFlag;
  frame.afterFlag = false;
}

function maskStringToken(walk: Walk, token: string): string {
  const value = String(JSON.parse(token));
  let masked = maskJsonString(value, walk);
  if (walk.atKey) {
    walk.atKey = false;
    walk.secret = SECRET_NAME.test(value);
  } else {
    const frame = walk.frames.at(-1);
    if (frame?.array === true) {
      frame.afterFlag = SECRET_FLAG.test(value) && SECRET_NAME.test(value);
    }
    if (walk.secret && !keptValue(value)) masked = SECRET;
  }
  return masked === value ? token : JSON.stringify(masked);
}

function maskJsonToken(walk: Walk, token: string): string {
  if (token === '{' || token === '[') {
    openContainer(walk, token === '[');
  } else if (token === '}' || token === ']') {
    walk.frames.pop();
    walk.atKey = false;
  } else if (token === ',') {
    nextItem(walk);
  } else if (token.startsWith('"')) {
    return maskStringToken(walk, token);
  } else if (walk.secret || walk.pem) {
    return JSON.stringify(SECRET);
  }
  return token;
}

function maskJsonStrings(json: string): string {
  const walk: Walk = {
    pem: false,
    curl: false,
    frames: [],
    atKey: false,
    secret: false,
  };
  return replaceJsonTokens(json, (token) => maskJsonToken(walk, token));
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
  return isJson(json) ? maskJsonStrings(json) : maskSecrets(json);
}
