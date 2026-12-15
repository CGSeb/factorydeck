import { compareText } from '../text/compare.ts';
import { agentName } from './agent-name.ts';

export const HEARTBEAT_SECONDS = 30;
const INSTANCE = /^[A-Za-z0-9_-]{16,64}$/;
const LABEL = /^[a-z0-9][a-z0-9._-]{0,39}$/;
const TRACKER = /^[a-z]{1,20}$/;
export const TRACKERS_ERROR = 'Trackers must be a list of tracker names';
const MAX_TRACKERS = 10;
export const LABELS_ERROR =
  'Labels must be at most 20 names of letters, digits, ., _ or -';
const MAX_VERSION = 40;
const MAX_AGENTS = 10;
export const MAX_LABELS = 20;
const MAX_SLOTS = 16;
const MAX_RUNS = 16;
const MAX_RUN_ID = Number.MAX_SAFE_INTEGER;
export const INSTANCE_ERROR =
  'Instance must be 16 to 64 letters, digits, - or _';

export interface Heartbeat {
  instance: string;
  start: boolean;
  version: string;
  agents: string[];
  labels: string[];
  trackers: string[];
  slots: number;
  runs: number[];
}

export type HeartbeatField = keyof Heartbeat;

export type CheckedHeartbeat =
  | { ok: true; heartbeat: Heartbeat }
  | { ok: false; error: string; field: HeartbeatField };

function refused(field: HeartbeatField, error: string): CheckedHeartbeat {
  return { ok: false, error, field };
}

function names(
  value: unknown,
  max: number,
  nameOf: (item: unknown) => string | undefined,
): string[] | undefined {
  if (!Array.isArray(value) || value.length > max) return undefined;
  const found: string[] = [];
  for (const item of value as unknown[]) {
    const name = nameOf(item);
    if (name === undefined) return undefined;
    if (!found.includes(name)) found.push(name);
  }
  return found;
}

export function agentNames(value: unknown): string[] | undefined {
  return names(value, MAX_AGENTS, agentName);
}

export function labelName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const label = value.trim().toLowerCase();
  return LABEL.test(label) ? label : undefined;
}

function trackerName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const tracker = value.trim().toLowerCase();
  return TRACKER.test(tracker) ? tracker : undefined;
}

function versionOf(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const version = value.trim();
  if (version.length < 1 || version.length > MAX_VERSION) return undefined;
  return version.includes('\0') ? undefined : version;
}

function isSlotCount(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_SLOTS
  );
}

export function isInstance(value: unknown): value is string {
  return typeof value === 'string' && INSTANCE.test(value);
}

function runIds(value: unknown): number[] | undefined {
  if (!Array.isArray(value) || value.length > MAX_RUNS) return undefined;
  const found = new Set<number>();
  for (const item of value as unknown[]) {
    if (
      typeof item !== 'number' ||
      !Number.isInteger(item) ||
      item < 1 ||
      item > MAX_RUN_ID
    ) {
      return undefined;
    }
    found.add(item);
  }
  return [...found];
}

function capacityOf(
  body: Record<string, unknown>,
):
  { runs: number[]; slots: number } | { error: string; field: HeartbeatField } {
  const { runs: listed = [], slots } = body;
  const runs = runIds(listed);
  if (runs === undefined) {
    return { error: 'Runs must be a list of run ids', field: 'runs' };
  }
  if (!isSlotCount(slots)) {
    return {
      error: 'Slots must be a whole number from 1 to 16',
      field: 'slots',
    };
  }
  return { runs, slots };
}

export function checkHeartbeat(
  body: Record<string, unknown>,
): CheckedHeartbeat {
  const {
    instance,
    start = false,
    version,
    agents,
    labels = [],
    trackers = [],
  } = body;
  if (!isInstance(instance)) return refused('instance', INSTANCE_ERROR);
  if (typeof start !== 'boolean') {
    return refused('start', 'Start must be true or false');
  }
  const trimmedVersion = versionOf(version);
  if (trimmedVersion === undefined) {
    return refused('version', 'Version is required');
  }
  const reported = agentNames(agents);
  if (reported === undefined) {
    return refused('agents', 'Agents must be a list of agent names');
  }
  const labelNames = names(labels, MAX_LABELS, labelName);
  if (labelNames === undefined) {
    return refused('labels', LABELS_ERROR);
  }
  const trackerNames = names(trackers, MAX_TRACKERS, trackerName);
  if (trackerNames === undefined) {
    return refused('trackers', TRACKERS_ERROR);
  }
  const capacity = capacityOf(body);
  if ('field' in capacity) return { ok: false, ...capacity };
  const { runs, slots } = capacity;
  return {
    ok: true,
    heartbeat: {
      instance,
      start,
      version: trimmedVersion,
      agents: reported,
      labels: labelNames.toSorted(compareText),
      trackers: trackerNames.toSorted(compareText),
      slots,
      runs,
    },
  };
}
