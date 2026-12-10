import { maskSecrets } from '../ingest/mask-secrets.ts';

export const REPORT_TEXT_LIMIT = 65_536;

const LONE_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

function cut(text: string): string {
  if (text.length <= REPORT_TEXT_LIMIT) return text;
  const chars = Array.from(text);
  return chars.length <= REPORT_TEXT_LIMIT
    ? text
    : `${chars.slice(0, REPORT_TEXT_LIMIT - 1).join('')}…`;
}

export function reportText(body: string): string {
  return cut(
    maskSecrets(body.replaceAll(LONE_SURROGATE, '\uFFFD').replaceAll('\0', '')),
  );
}

export function webUrl(value: string): string | null {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === 'http:' || url.protocol === 'https:'
    ? url.href
    : null;
}

export function noteUrl(
  requestUrl: string,
  id: number | undefined,
): string | null {
  const base = id === undefined ? null : webUrl(requestUrl);
  if (base === null || id === undefined) return null;
  const url = new URL(base);
  url.hash = `note_${String(id)}`;
  return url.href;
}
