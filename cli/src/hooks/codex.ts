import { parse } from 'smol-toml';
import { isOurCommand } from './command.ts';

interface Span {
  start: number;
  end: number;
}

export interface CodexConfig {
  text: string;
  notify: string[] | undefined;
  span: Span | undefined;
  topEnd: number;
}

export type CodexInstall =
  | { change: 'installed' | 'updated' | 'unchanged'; text: string }
  | { usedBy: string };

const HEADER = /[ \t]*\[/y;
const NOTIFY_KEY = /[ \t]*(?:notify|"notify"|'notify')[ \t]*=/y;
const COMMENT = /^[ \t]*#/;

function parsed(text: string): Record<string, unknown> | undefined {
  try {
    return parse(text);
  } catch {
    return undefined;
  }
}

function startsAt(pattern: RegExp, text: string, index: number): boolean {
  pattern.lastIndex = index;
  return pattern.test(text);
}

function lineStarts(text: string): number[] {
  const starts = [0];
  for (let index = text.indexOf('\n'); index !== -1;) {
    starts.push(index + 1);
    index = text.indexOf('\n', index + 1);
  }
  return starts.filter((start) => start < text.length);
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function notifySpan(text: string, starts: number[], topEnd: number): Span {
  const start = starts.find(
    (index) =>
      index < topEnd &&
      startsAt(NOTIFY_KEY, text, index) &&
      parsed(text.slice(0, index)) !== undefined,
  );
  if (start === undefined) return { start: topEnd, end: topEnd };
  const ends = [...starts.filter((index) => index > start), text.length];
  const end =
    ends.find(
      (index) => parsed(text.slice(start, index))?.['notify'] !== undefined,
    ) ?? topEnd;
  return { start, end };
}

export function readCodex(text: string): CodexConfig | undefined {
  const table = parsed(text);
  if (table === undefined) return undefined;
  const notify = table['notify'];
  if (notify !== undefined && !isStringArray(notify)) return undefined;
  const starts = lineStarts(text);
  const topEnd =
    starts.find(
      (index) =>
        startsAt(HEADER, text, index) &&
        parsed(text.slice(0, index)) !== undefined,
    ) ?? text.length;
  const span =
    notify === undefined ? undefined : notifySpan(text, starts, topEnd);
  return { text, notify, span, topEnd };
}

function tomlString(value: string): string {
  return /^[^'\p{Cc}]*$/u.test(value) ? `'${value}'` : JSON.stringify(value);
}

function lineEnding(text: string): string {
  return text.includes('\r\n') ? '\r\n' : '\n';
}

export function notifyLine(args: string[]): string {
  return `notify = [${args.map((arg) => tomlString(arg)).join(', ')}]`;
}

export function isOurNotify(notify: string[]): boolean {
  return isOurCommand(notify.join(' '));
}

function insertionPoint(text: string, topEnd: number): number {
  let point = topEnd;
  while (point > 0) {
    const previous = text.lastIndexOf('\n', point - 2) + 1;
    const line = text.slice(previous, point);
    if (!COMMENT.test(line) || parsed(text.slice(0, previous)) === undefined) {
      break;
    }
    point = previous;
  }
  return point;
}

function inserted(config: CodexConfig, line: string): string {
  const { text, topEnd } = config;
  const eol = lineEnding(text);
  if (topEnd === text.length) {
    const separator = text === '' || text.endsWith('\n') ? '' : eol;
    return `${text}${separator}${line}${eol}`;
  }
  const point = insertionPoint(text, topEnd);
  return `${text.slice(0, point)}${line}${eol}${eol}${text.slice(point)}`;
}

function replaced(config: CodexConfig, span: Span, line: string): string {
  const { text } = config;
  const kept = text.slice(span.start, span.end);
  const ending = kept.endsWith('\r\n')
    ? '\r\n'
    : kept.endsWith('\n')
      ? '\n'
      : '';
  return `${text.slice(0, span.start)}${line}${ending}${text.slice(span.end)}`;
}

function withoutNotify(text: string): string | undefined {
  const table = parsed(text);
  if (table === undefined) return undefined;
  Reflect.deleteProperty(table, 'notify');
  return JSON.stringify(table);
}

function keepsTheRest(
  before: string,
  after: string,
  notify: string[] | undefined,
): boolean {
  const written = parsed(after)?.['notify'];
  const same =
    notify === undefined
      ? written === undefined
      : isStringArray(written) && written.join('\0') === notify.join('\0');
  return same && withoutNotify(after) === withoutNotify(before);
}

export function installCodex(
  config: CodexConfig,
  args: string[],
): CodexInstall | undefined {
  const result = plannedInstall(config, args);
  if ('usedBy' in result || result.change === 'unchanged') return result;
  return keepsTheRest(config.text, result.text, args) ? result : undefined;
}

function plannedInstall(config: CodexConfig, args: string[]): CodexInstall {
  const line = notifyLine(args);
  const { notify, span } = config;
  if (notify === undefined || span === undefined) {
    return { change: 'installed', text: inserted(config, line) };
  }
  if (notify.length === 0) {
    return { change: 'installed', text: replaced(config, span, line) };
  }
  if (!isOurNotify(notify)) return { usedBy: notify[0] ?? '' };
  if (notify.join('\0') === args.join('\0')) {
    return { change: 'unchanged', text: config.text };
  }
  return { change: 'updated', text: replaced(config, span, line) };
}

function blankAt(text: string, index: number): number {
  if (text.startsWith('\r\n', index)) return 2;
  return text.startsWith('\n', index) ? 1 : 0;
}

export function uninstallCodex(
  config: CodexConfig,
): { text: string } | 'not installed' | undefined {
  const { notify, span, text } = config;
  if (notify === undefined || span === undefined || !isOurNotify(notify)) {
    return 'not installed';
  }
  const before = text.slice(0, span.start);
  const blank = blankAt(text, span.end);
  const atBlank = span.start === 0 || /\n\r?\n$/.test(before);
  const beforeHeader = /^[ \t]*[[#]/.test(text.slice(span.end + blank));
  const dropped = blank > 0 && (atBlank || beforeHeader) ? blank : 0;
  const next = `${before}${text.slice(span.end + dropped)}`;
  return keepsTheRest(text, next, undefined) ? { text: next } : undefined;
}
