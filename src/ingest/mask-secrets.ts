export const SECRET = '[secret]';

const PEM_BEGIN = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g;
const PEM_END = /-----END [A-Z0-9 ]*PRIVATE KEY-----/g;

const TOKEN =
  /(?<![A-Za-z0-9_-])(?:(?:ghp_|gho_|ghu_|ghs_|ghr_|github_pat_|glpat-|sk-ant-|sk-|xoxb-|xoxp-)[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16})/g;

const AUTH_SCHEME = /\b(Bearer|Basic)([ \t]+)[A-Za-z0-9._~+/=-]+/gi;

const URL_CREDENTIALS =
  /(?<![A-Za-z0-9+.-])([A-Za-z][A-Za-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/]*@/g;

const CURL_LINE = /\bcurl\b[^\n]*/g;
const CURL_USER =
  /(\s(?:-u[ \t]*|--user(?:[ \t]+|=)))("[^"\n]*:[^"\n]*"|'[^'\n]*:[^'\n]*'|[^\s:'"]+:[^\s'"]+)/g;

const ASSIGNMENT =
  /(?:(?<![A-Za-z0-9_.-])(?:(["'])([A-Za-z0-9_][A-Za-z0-9_.-]*)\1|([A-Za-z0-9_][A-Za-z0-9_.-]*))|\\"([A-Za-z0-9_][A-Za-z0-9_.-]*)\\")[ \t]*[=:][ \t]*|(?<![A-Za-z0-9_.-])--([A-Za-z0-9][A-Za-z0-9_-]*)(?:[ \t]*=[ \t]*|[ \t]+)/g;
const SECRET_NAME = /(?:token|secret|key)$|passw(?:or)?d/i;
const QUOTED_VALUE = {
  '"': /"(?:[^"\\\n]|\\.)*"?/y,
  "'": /'(?:[^'\\\n]|\\.)*'?/y,
};
const ESCAPED_QUOTE = '\\"';
const JSON_BACKSLASH_OR_LINE_END = /\\[\\nr]/g;
const ESCAPED_BACKSLASH = '\\\\';
const ESCAPED_VALUE = /\\"(?:[^"\\\n]|\\[^"])*(?:\\")?/y;
const PLAIN_VALUE = /\$\{[^}\s]*\}|[^\s"'&;,}]*/y;
const REFERENCE = /^\$(?:[A-Za-z_][A-Za-z0-9_]*|\{[^}\s]*\})$/;

function maskPem(text: string): string {
  let result = '';
  let from = 0;
  PEM_BEGIN.lastIndex = 0;
  for (;;) {
    const begin = PEM_BEGIN.exec(text);
    if (begin === null) return result + text.slice(from);
    PEM_END.lastIndex = PEM_BEGIN.lastIndex;
    const end = PEM_END.exec(text);
    result += text.slice(from, begin.index) + SECRET;
    if (end === null) return result;
    from = PEM_END.lastIndex;
    PEM_BEGIN.lastIndex = from;
  }
}

function maskCurlUser(text: string): string {
  return text.replaceAll(CURL_LINE, (line) =>
    line.replaceAll(CURL_USER, (_match, flag: string, credentials: string) => {
      const quote =
        credentials[0] === '"' || credentials[0] === "'" ? credentials[0] : '';
      return `${flag}${quote}${SECRET}${quote}`;
    }),
  );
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

function maskedValue(text: string, at: number): { end: number; text: string } {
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
  PLAIN_VALUE.lastIndex = at;
  const value = PLAIN_VALUE.exec(text)?.[0] ?? '';
  return { end: at + value.length, text: keptValue(value) ? value : SECRET };
}

function maskAssignments(text: string): string {
  let result = '';
  let from = 0;
  ASSIGNMENT.lastIndex = 0;
  for (;;) {
    const match = ASSIGNMENT.exec(text);
    if (match === null) return result + text.slice(from);
    const name = match[2] ?? match[3] ?? match[4] ?? match[5] ?? '';
    if (!SECRET_NAME.test(name)) continue;
    const valueAt = ASSIGNMENT.lastIndex;
    const value = maskedValue(text, valueAt);
    result += text.slice(from, valueAt) + value.text;
    from = value.end;
    ASSIGNMENT.lastIndex = Math.max(value.end, valueAt);
  }
}

function maskLine(text: string): string {
  if (text === '') return '';
  const tokens = text.replaceAll(TOKEN, SECRET);
  const auth = tokens.replaceAll(AUTH_SCHEME, `$1$2${SECRET}`);
  const urls = auth.replaceAll(URL_CREDENTIALS, `$1${SECRET}@`);
  return maskAssignments(maskCurlUser(urls));
}

export function maskSecrets(text: string): string {
  return maskLine(maskPem(text));
}

export function maskCompactJsonSecrets(json: string): string {
  const text = maskPem(json);
  let result = '';
  let from = 0;
  for (const { 0: escape, index } of text.matchAll(
    JSON_BACKSLASH_OR_LINE_END,
  )) {
    if (escape === ESCAPED_BACKSLASH) continue;
    result += maskLine(text.slice(from, index)) + escape;
    from = index + escape.length;
  }
  return result + maskLine(text.slice(from));
}
