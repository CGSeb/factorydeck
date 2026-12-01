import { agentName } from './agent-name.ts';

export const HEARTBEAT_SECONDS = 30;
const INSTANCE = /^[A-Za-z0-9_-]{16,64}$/;
const LABEL = /^[a-z0-9][a-z0-9._-]{0,39}$/;
const MAX_VERSION = 40;
const MAX_AGENTS = 10;
const MAX_LABELS = 20;
const MAX_SLOTS = 16;

export interface Heartbeat {
  instance: string;
  start: boolean;
  version: string;
  agents: string[];
  labels: string[];
  slots: number;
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

function labelName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const label = value.trim().toLowerCase();
  return LABEL.test(label) ? label : undefined;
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

export function checkHeartbeat(
  body: Record<string, unknown>,
): CheckedHeartbeat {
  const { instance, start = false, version, agents, labels = [] } = body;
  if (typeof instance !== 'string' || !INSTANCE.test(instance)) {
    return refused(
      'instance',
      'Instance must be 16 to 64 letters, digits, - or _',
    );
  }
  if (typeof start !== 'boolean') {
    return refused('start', 'Start must be true or false');
  }
  const trimmedVersion = versionOf(version);
  if (trimmedVersion === undefined) {
    return refused('version', 'Version is required');
  }
  const agentNames = names(agents, MAX_AGENTS, agentName);
  if (agentNames === undefined) {
    return refused('agents', 'Agents must be a list of agent names');
  }
  const labelNames = names(labels, MAX_LABELS, labelName);
  if (labelNames === undefined) {
    return refused(
      'labels',
      'Labels must be at most 20 names of letters, digits, ., _ or -',
    );
  }
  const { slots } = body;
  if (!isSlotCount(slots)) {
    return refused('slots', 'Slots must be a whole number from 1 to 16');
  }
  return {
    ok: true,
    heartbeat: {
      instance,
      start,
      version: trimmedVersion,
      agents: agentNames,
      labels: labelNames.toSorted(),
      slots,
    },
  };
}
