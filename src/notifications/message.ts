import { cutHead } from '../frictions/log-texts.ts';
import type { Message, MessageLink } from './types.ts';

export const MAX_TITLE = 200;
export const MAX_LINES = 20;
export const MAX_LINE = 500;
export const MAX_LINKS = 5;
export const MAX_DATA_BYTES = 8192;
export const MAX_KEY = 300;

export function cutTo(text: string, max: number): string {
  return text.length > max ? cutHead(text, max - 1) : text;
}

function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function isAbsoluteUrl(value: unknown): boolean {
  if (typeof value !== 'string' || !URL.canParse(value)) return false;
  const { protocol } = new URL(value);
  return protocol === 'http:' || protocol === 'https:';
}

function isLink(link: unknown): link is MessageLink {
  if (!isPlainObject(link) || typeof link['label'] !== 'string') return false;
  if ('url' in link) return !('path' in link) && isAbsoluteUrl(link['url']);
  const path = link['path'];
  return typeof path === 'string' && path.startsWith('/');
}

function dataBytes(data: unknown): number {
  try {
    return Buffer.byteLength(JSON.stringify(data), 'utf8');
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

function messageProblem(message: Message): string | undefined {
  if (!isPlainObject(message)) return 'not an object';
  if (!isText(message.title, MAX_TITLE)) return 'title';
  const { lines, links, data } = message;
  if (!Array.isArray(lines) || lines.length > MAX_LINES) return 'lines';
  if (!lines.every((line) => isText(line, MAX_LINE))) return 'line';
  if (!Array.isArray(links) || links.length > MAX_LINKS) return 'links';
  if (!links.every(isLink)) return 'link';
  if (!isPlainObject(data) || dataBytes(data) > MAX_DATA_BYTES) return 'data';
  return undefined;
}

export function assertMessage(message: Message): void {
  const problem = messageProblem(message);
  if (problem !== undefined) {
    throw new Error(`Notification message out of bounds: ${problem}`);
  }
}

export function assertEventKey(key: string): void {
  if (typeof key !== 'string' || key.length < 1 || key.length > MAX_KEY) {
    throw new Error('Notification event key must be 1 to 300 characters');
  }
}

export interface ResolvedLink {
  label: string;
  url: string;
}

export function resolvedLinks(
  links: readonly MessageLink[],
  publicUrl: string | undefined,
): ResolvedLink[] {
  return links.flatMap((link) => {
    if ('url' in link) return [{ label: link.label, url: link.url }];
    if (publicUrl === undefined) return [];
    return [{ label: link.label, url: `${publicUrl}${link.path}` }];
  });
}
