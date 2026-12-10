import { STAGE_LABEL_KEYS, type StageLabelKey } from './outcome.ts';
import type { IssueStage, LabelChange, StateEvent } from './types.ts';

export const BOARD_GROUPS = [
  'backlog',
  'ready',
  'working',
  'in-review',
  'merged',
] as const;

export type BoardGroup = (typeof BOARD_GROUPS)[number];

export interface StagePeriod {
  group: BoardGroup;
  from: string | null;
  until: string | null;
}

export type LabelHistories = Record<StageLabelKey, readonly LabelChange[]>;

export interface StageReplay {
  start: number;
  end: number | null;
  labels: LabelHistories;
  stateEvents: readonly StateEvent[];
  mergedAt: number | null;
  stage: IssueStage;
  closedAt: number | null;
}

const LABEL_GROUPS: Record<StageLabelKey, BoardGroup> = {
  blocked: 'backlog',
  needs_spec: 'backlog',
  review: 'in-review',
  working: 'working',
  ready: 'ready',
};

const STAGE_GROUPS: Record<IssueStage, BoardGroup | null> = {
  merged: 'merged',
  'merged-by-person': 'merged',
  'merged-after-person': 'merged',
  closed: null,
  blocked: 'backlog',
  'needs-spec': 'backlog',
  'in-review': 'in-review',
  working: 'working',
  ready: 'ready',
  open: 'backlog',
};

export function stageGroup(stage: IssueStage): BoardGroup | null {
  return STAGE_GROUPS[stage];
}

export function isMergedStage(stage: IssueStage): boolean {
  return stageGroup(stage) === 'merged';
}

type Change =
  | { at: number; key: StageLabelKey; added: boolean }
  | { at: number; key: 'closed'; added: boolean };

function changesOf({ labels, stateEvents }: StageReplay): Change[] {
  const changes: Change[] = [
    ...STAGE_LABEL_KEYS.flatMap((key) =>
      labels[key].map((change): Change => ({
        at: Date.parse(change.at),
        key,
        added: change.added,
      })),
    ),
    ...stateEvents.map((event): Change => ({
      at: Date.parse(event.at),
      key: 'closed',
      added: event.state === 'closed',
    })),
  ];
  return changes
    .filter((change) => !Number.isNaN(change.at))
    .sort((left, right) => left.at - right.at);
}

function groupOf(carried: ReadonlySet<StageLabelKey | 'closed'>) {
  if (carried.has('closed')) return null;
  const key = STAGE_LABEL_KEYS.find((name) => carried.has(name));
  return key === undefined ? 'backlog' : LABEL_GROUPS[key];
}

function isoOf(at: number | null): string | null {
  return at === null ? null : new Date(at).toISOString();
}

interface Replayed {
  periods: StagePeriod[];
  last: BoardGroup | null;
}

interface Stay {
  group: BoardGroup;
  from: number;
}

function periodOf({ group, from }: Stay, until: number | null): StagePeriod {
  return { group, from: isoOf(from), until: isoOf(until) };
}

function momentsOf(
  changes: readonly Change[],
  start: number,
  limit: number,
): number[] {
  const later = changes
    .map((change) => change.at)
    .filter((at) => at > start && at < limit);
  return [...new Set(start < limit ? [start, ...later] : later)];
}

type Carried = Set<StageLabelKey | 'closed'>;

function applyUntil(
  changes: readonly Change[],
  index: number,
  at: number,
  carried: Carried,
): number {
  let next = index;
  for (const change of changes.slice(index)) {
    if (change.at > at) break;
    if (change.added) carried.add(change.key);
    else carried.delete(change.key);
    next += 1;
  }
  return next;
}

function groupsAt(
  changes: readonly Change[],
  moments: readonly number[],
): { at: number; group: BoardGroup | null }[] {
  const carried: Carried = new Set();
  let index = 0;
  return moments.map((at) => {
    index = applyUntil(changes, index, at, carried);
    return { at, group: groupOf(carried) };
  });
}

function staysOf(
  moments: readonly { at: number; group: BoardGroup | null }[],
): {
  periods: StagePeriod[];
  stay: Stay | null;
} {
  const periods: StagePeriod[] = [];
  let stay = null as Stay | null;
  for (const { at, group } of moments) {
    if (stay?.group === group) continue;
    if (stay !== null) periods.push(periodOf(stay, at));
    stay = group === null ? null : { group, from: at };
  }
  return { periods, stay };
}

function replay(input: StageReplay): Replayed {
  const merge =
    input.mergedAt === null ? null : Math.max(input.mergedAt, input.start);
  const limit = Math.min(input.end ?? Infinity, merge ?? Infinity);
  const changes = changesOf(input);
  const { periods, stay } = staysOf(
    groupsAt(changes, momentsOf(changes, input.start, limit)),
  );
  if (merge !== null) {
    if (stay !== null) periods.push(periodOf(stay, merge));
    periods.push({ group: 'merged', from: isoOf(merge), until: null });
    return { periods, last: 'merged' };
  }
  if (stay === null) return { periods, last: null };
  periods.push(periodOf(stay, null));
  return { periods, last: stay.group };
}

export function stagePeriods(input: StageReplay): StagePeriod[] {
  const { periods, last } = replay(input);
  const shown = stageGroup(input.stage);
  const final = periods.at(-1);
  if (shown === null) {
    if (final !== undefined && final.until === null) {
      final.until = isoOf(input.closedAt);
    }
    return periods;
  }
  if (last === shown) return periods;
  if (final !== undefined) final.until = null;
  return [...periods, { group: shown, from: null, until: null }];
}
