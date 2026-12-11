import { useState } from 'react';

export const MARK_COUNT = 4;
export const MIN_BAR_PX = 4;

export interface TimelineSpan {
  firstAt: string | null;
  lastAt: string | null;
}

export interface TimelineTimes {
  id: string;
  firstAt: string | null;
  lastAt: string | null;
  tokens: number;
}

export type Placement =
  { kind: 'empty' } | { kind: 'bar'; left: number; width: number };

interface Range {
  from: number;
  to: number;
}

function time(at: string | null): number | null {
  if (at === null) return null;
  const parsed = Date.parse(at);
  return Number.isNaN(parsed) ? null : parsed;
}

function spanRange(span: TimelineSpan): Range | null {
  const from = time(span.firstAt);
  const to = time(span.lastAt);
  if (from === null || to === null || to < from) return null;
  return { from, to };
}

function sameDay(from: number, to: number): boolean {
  return new Date(from).toDateString() === new Date(to).toDateString();
}

function openRange(span: TimelineSpan): Range | null {
  const range = spanRange(span);
  return range === null || range.to === range.from ? null : range;
}

export function spanWithDay(span: TimelineSpan): boolean | null {
  const range = openRange(span);
  return range === null ? null : !sameDay(range.from, range.to);
}

export function timeMarks(
  span: TimelineSpan,
  format: (at: string, withDay: boolean) => string,
): string[] {
  const range = openRange(span);
  if (range === null) return [];
  const withDay = !sameDay(range.from, range.to);
  const step = (range.to - range.from) / (MARK_COUNT - 1);
  return Array.from({ length: MARK_COUNT }, (_, index) =>
    format(new Date(range.from + step * index).toISOString(), withDay),
  );
}

export interface MarkPosition {
  left: string;
  shift: string;
}

export function markPosition(index: number, count: number): MarkPosition {
  const left = count <= 1 ? 0 : (index * 100) / (count - 1);
  const shift = left === 0 ? 0 : left === 100 ? -100 : -50;
  return { left: `${String(left)}%`, shift: `${String(shift)}%` };
}

function percentOf(at: number, range: Range): number {
  const length = range.to - range.from;
  if (length <= 0) return 0;
  return Math.min(100, Math.max(0, ((at - range.from) / length) * 100));
}

export function placement(
  agent: Pick<TimelineTimes, 'firstAt' | 'lastAt'>,
  span: TimelineSpan,
): Placement {
  const start = time(agent.firstAt);
  const end = time(agent.lastAt);
  if (start === null || end === null) return { kind: 'empty' };
  const range = openRange(span);
  if (range === null) return { kind: 'bar', left: 0, width: 0 };
  const left = percentOf(start, range);
  return {
    kind: 'bar',
    left,
    width: Math.max(0, percentOf(end, range) - left),
  };
}

function own(agent: TimelineTimes): string {
  return [agent.firstAt, agent.lastAt, String(agent.tokens)].join(' ');
}

interface Seen {
  signature: string;
  owns: ReadonlyMap<string, string>;
  easing: ReadonlySet<string>;
}

function seenOf(
  span: TimelineSpan,
  agents: readonly TimelineTimes[],
  before: Seen | null,
): Seen {
  const owns = new Map(agents.map((agent) => [agent.id, own(agent)]));
  const signature = JSON.stringify([span, [...owns]]);
  const easing = new Set(
    [...owns]
      .filter(([id, value]) => {
        const previous = before?.owns.get(id);
        return previous !== undefined && previous !== value;
      })
      .map(([id]) => id),
  );
  return { signature, owns, easing };
}

export function changedSince(
  before: Seen | null,
  span: TimelineSpan,
  agents: readonly TimelineTimes[],
): Seen {
  const next = seenOf(span, agents, before);
  return before !== null && before.signature === next.signature ? before : next;
}

export function useEasing(
  span: TimelineSpan,
  agents: readonly TimelineTimes[],
): ReadonlySet<string> {
  const [seen, setSeen] = useState(() => changedSince(null, span, agents));
  const next = changedSince(seen, span, agents);
  if (next !== seen) setSeen(next);
  return next.easing;
}
