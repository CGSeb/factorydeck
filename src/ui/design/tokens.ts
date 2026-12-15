export interface DesignToken {
  name: string;
  value: string;
}

const PREFIX = '--fd-';
const NAME_CHARACTER = /[\w-]/;
const SPACE = /\s/;

function after(css: string, from: number, character: RegExp): number {
  let index = from;
  while (index < css.length && character.test(css.charAt(index))) index += 1;
  return index;
}

function declarationAt(
  css: string,
  start: number,
  end: number,
): DesignToken | number {
  const nameEnd = after(css, start + PREFIX.length, NAME_CHARACTER);
  const colon = after(css, nameEnd, SPACE);
  if (nameEnd === start + PREFIX.length || css.charAt(colon) !== ':') {
    return nameEnd;
  }
  const valueStart = after(css, colon + 1, SPACE);
  if (valueStart === colon + 1 && valueStart === end) return nameEnd;
  return {
    name: css.slice(start, nameEnd),
    value: css.slice(valueStart, end).replaceAll(/\s+/g, ' ').trim(),
  };
}

export function parseTokens(css: string): DesignToken[] {
  const tokens: DesignToken[] = [];
  let from = 0;
  let end = -1;
  for (;;) {
    const start = css.indexOf(PREFIX, from);
    if (start === -1) return tokens;
    if (end < start) end = css.indexOf(';', start);
    if (end === -1) return tokens;
    const found = declarationAt(css, start, end);
    if (typeof found === 'number') from = found;
    else {
      tokens.push(found);
      from = end + 1;
    }
  }
}

export function tokenValues(css: string): Map<string, string> {
  return new Map(parseTokens(css).map(({ name, value }) => [name, value]));
}

const COLOR_VALUE = /^(?:#|rgba?\()/;

export function colorTokens(tokens: DesignToken[]): DesignToken[] {
  return tokens.filter(({ value }) => COLOR_VALUE.test(value));
}
