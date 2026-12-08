import {
  type Json,
  field,
  labelColor,
  list,
  positive,
  requiredTime,
  text,
  time,
} from '../git-host/parse.ts';
import { stateOf } from '../git-host/state-events.ts';
import type {
  IssueAssignee,
  IssueLabel,
  LabelEvent,
  StateEvent,
  TicketRecord,
} from '../git-host/types.ts';
import { parseReference } from '../issues/reference.ts';

export const CLOSED_STATE_TYPES: ReadonlySet<string> = new Set([
  'completed',
  'canceled',
  'duplicate',
]);

export interface LinearState {
  name: string;
  type: string;
  color: string | null;
}

export interface HistoryEntry {
  at: string;
  from: LinearState | null;
  to: LinearState | null;
}

export function linearStateOf(value: unknown): LinearState | null {
  const name = text(field(value, 'name'));
  if (name === '') return null;
  return {
    name,
    type: text(field(value, 'type')),
    color: labelColor(field(value, 'color')),
  };
}

function isClosed(state: LinearState | null): boolean {
  return state !== null && CLOSED_STATE_TYPES.has(state.type);
}

export function historyEntryOf(node: Json): HistoryEntry | undefined {
  const at = time(node['createdAt']);
  const from = linearStateOf(node['fromState']);
  const to = linearStateOf(node['toState']);
  if (at === null || (from === null && to === null)) return undefined;
  return { at, from, to };
}

export function inHistoryOrder(
  entries: readonly HistoryEntry[],
): HistoryEntry[] {
  return [...entries].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

function flowName(name: string): string {
  return name.trim().toLowerCase();
}

interface TicketLabels {
  labels: IssueLabel[];
  ignoredLabels: string[];
}

function labelsOf(
  node: Json,
  state: LinearState | null,
  mapped: ReadonlySet<string>,
): TicketLabels {
  const flow = new Set([...mapped].map(flowName));
  const labels = new Map<string, IssueLabel>();
  const ignored = new Set<string>();
  for (const label of list(field(node['labels'], 'nodes'))) {
    const name = text(label['name']);
    if (name === '') continue;
    if (flow.has(flowName(name))) ignored.add(name);
    else if (!labels.has(name)) {
      labels.set(name, { name, color: labelColor(label['color']) });
    }
  }
  if (state !== null && mapped.has(state.name) && !labels.has(state.name)) {
    labels.set(state.name, { name: state.name, color: state.color });
  }
  return { labels: [...labels.values()], ignoredLabels: [...ignored] };
}

function assigneesOf(value: unknown): IssueAssignee[] {
  const login = text(field(value, 'displayName'));
  if (login === '') return [];
  return [{ login, name: text(field(value, 'name')).trim() }];
}

interface Events {
  labelEvents: LabelEvent[];
  stateEvents: StateEvent[];
}

function labelEventsOf(
  { at, from, to }: HistoryEntry,
  mapped: ReadonlySet<string>,
): LabelEvent[] {
  return [
    ...(from !== null && mapped.has(from.name)
      ? [{ label: from.name, added: false, at }]
      : []),
    ...(to !== null && mapped.has(to.name)
      ? [{ label: to.name, added: true, at }]
      : []),
  ];
}

function stateEventsOf({ at, from, to }: HistoryEntry): StateEvent[] {
  if (isClosed(to) && !isClosed(from)) return [{ state: 'closed', at }];
  if (isClosed(from) && to !== null && !isClosed(to)) {
    return [{ state: 'reopened', at }];
  }
  return [];
}

function eventsOf(
  history: readonly HistoryEntry[],
  current: LinearState | null,
  createdAt: string,
  mapped: ReadonlySet<string>,
): Events {
  const [oldest] = history;
  const first = oldest === undefined ? current : oldest.from;
  const created: HistoryEntry = { at: createdAt, from: null, to: first };
  const entries = [created, ...history];
  return {
    labelEvents: entries.flatMap((entry) => labelEventsOf(entry, mapped)),
    stateEvents: entries.flatMap(stateEventsOf),
  };
}

function closedAtOf(
  node: Json,
  state: LinearState | null,
  history: readonly HistoryEntry[],
  createdAt: string,
): string | null {
  if (!isClosed(state)) return null;
  const entered = history.findLast((entry) => entry.to?.name === state?.name);
  return (
    time(node['completedAt']) ??
    time(node['canceledAt']) ??
    entered?.at ??
    createdAt
  );
}

export function linearTicket(
  node: Json,
  history: readonly HistoryEntry[],
  mapped: ReadonlySet<string>,
  now: string,
): TicketRecord | undefined {
  const ref = parseReference(text(node['identifier']));
  if (ref === null || /^[0-9]/.test(ref)) return undefined;
  const createdAt = requiredTime(node['createdAt'], now);
  const state = linearStateOf(node['state']);
  const ordered = inHistoryOrder(history);
  const events = eventsOf(ordered, state, createdAt, mapped);
  return {
    ref,
    number: null,
    title: text(node['title']),
    state: isClosed(state) ? 'closed' : 'open',
    ...labelsOf(node, state, mapped),
    url: text(node['url']),
    createdAt,
    closedAt: closedAtOf(node, state, ordered, createdAt),
    updatedAt: requiredTime(node['updatedAt'], createdAt),
    ...stateOf(events.stateEvents),
    labelEvents: events.labelEvents,
    milestone: positive(field(node['cycle'], 'number')) ?? null,
    assignees: assigneesOf(node['assignee']),
  };
}
