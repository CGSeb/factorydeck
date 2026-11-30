const QUOTE_STOP = { '"': /["\\\n]/g, "'": /['\\\n]/g };
const ESCAPED_STOP = /["\\\n]/g;
const LINE_TERMINATOR = /^[\n\r\u2028\u2029]$/;
const PLAIN_VALUE = /[^\s"'&;,}]*/y;
const REFERENCE_STOP = /[}\s]/g;

export type Quote = keyof typeof QUOTE_STOP;

export interface Scan {
  referenceStop: number;
}

function nextStop(pattern: RegExp, text: string, from: number): number {
  pattern.lastIndex = from;
  return pattern.exec(text)?.index ?? text.length;
}

export function quotedValueEnd(text: string, at: number, quote: Quote): number {
  let from = at + 1;
  for (;;) {
    const stop = nextStop(QUOTE_STOP[quote], text, from);
    if (text[stop] === quote) return stop + 1;
    if (text[stop] !== '\\') return stop;
    const escaped = text[stop + 1];
    if (escaped === undefined || LINE_TERMINATOR.test(escaped)) return stop;
    from = stop + 2;
  }
}

export function escapedValueEnd(text: string, at: number): number {
  let from = at + 2;
  for (;;) {
    const stop = nextStop(ESCAPED_STOP, text, from);
    if (text[stop] !== '\\') return stop;
    const escaped = text[stop + 1];
    if (escaped === undefined) return stop;
    if (escaped === '"') return stop + 2;
    from = stop + 2;
  }
}

export function plainValueEnd(text: string, at: number, scan: Scan): number {
  if (text.startsWith('${', at)) {
    if (scan.referenceStop < at + 2) {
      scan.referenceStop = nextStop(REFERENCE_STOP, text, at + 2);
    }
    if (text[scan.referenceStop] === '}') return scan.referenceStop + 1;
  }
  PLAIN_VALUE.lastIndex = at;
  return at + (PLAIN_VALUE.exec(text)?.[0].length ?? 0);
}
