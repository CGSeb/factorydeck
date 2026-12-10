import {
  type Json,
  field,
  isJson,
  list,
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
import { fixVersionMilestone } from './jira-versions.ts';

export const JIRA_DONE = 'done';

export const JIRA_CATEGORY_COLORS: Readonly<Record<string, string>> = {
  new: '#42526E',
  indeterminate: '#0052CC',
  done: '#00875A',
};

export interface JiraTicketNode {
  id: string;
  key: string;
  status: { id: string; name: string; category: string };
  createdAt: string;
  projectKey: string | null;
  fields: Json;
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

export function jiraTicketNode(value: unknown): JiraTicketNode | undefined {
  if (!isJson(value)) return undefined;
  const { fields } = value;
  const id = nonEmpty(value['id']);
  const key = nonEmpty(value['key']);
  const status = field(fields, 'status');
  const name = nonEmpty(field(status, 'name'));
  const category = nonEmpty(field(field(status, 'statusCategory'), 'key'));
  const createdAt = time(field(fields, 'created'));
  if (!isJson(fields) || id === undefined || key === undefined) {
    return undefined;
  }
  if (name === undefined || category === undefined || createdAt === null) {
    return undefined;
  }
  const projectKey = nonEmpty(field(fields['project'], 'key')) ?? null;
  return {
    id,
    key,
    status: { id: text(field(status, 'id')), name, category },
    createdAt,
    projectKey,
    fields,
  };
}

export interface StatusChange {
  at: string;
  entry: string;
  from: { id: string; name: string };
  to: { id: string; name: string };
}

function numericId(id: string): bigint | null {
  return /^[0-9]{1,30}$/.test(id) ? BigInt(id) : null;
}

function byEntryId(left: string, right: string): number {
  const a = numericId(left);
  const b = numericId(right);
  if (a === null || b === null) return 0;
  return a < b ? -1 : a > b ? 1 : 0;
}

function historyTime(value: unknown): string | null {
  if (typeof value !== 'number') return time(value);
  return Number.isFinite(value) ? time(new Date(value).toISOString()) : null;
}

export function statusChangesOf(histories: readonly Json[]): StatusChange[] {
  const changes = histories.flatMap((history) => {
    const at = historyTime(history['created']);
    if (at === null) return [];
    const entry = text(history['id']);
    return list(history['items'])
      .filter((item) => item['fieldId'] === 'status')
      .map((item) => ({
        at,
        entry,
        from: { id: text(item['from']), name: text(item['fromString']) },
        to: { id: text(item['to']), name: text(item['toString']) },
      }));
  });
  return changes.sort(
    (a, b) =>
      (a.at < b.at ? -1 : a.at > b.at ? 1 : 0) || byEntryId(a.entry, b.entry),
  );
}

export interface JiraTicketContext {
  site: string;
  mapped: ReadonlySet<string>;
  categories: ReadonlyMap<string, string>;
  names: ReadonlyMap<string, string>;
}

function flowName(name: string): string {
  return name.trim().toLowerCase();
}

function labelsOf(
  node: JiraTicketNode,
  mapped: ReadonlySet<string>,
): { labels: IssueLabel[]; ignoredLabels: string[] } {
  const flow = new Set([...mapped].map(flowName));
  const labels = new Map<string, IssueLabel>();
  const ignored = new Set<string>();
  for (const value of Array.isArray(node.fields['labels'])
    ? node.fields['labels']
    : []) {
    const name = text(value);
    if (name === '') continue;
    if (flow.has(flowName(name))) ignored.add(name);
    else labels.set(name, { name, color: null });
  }
  const { name, category } = node.status;
  if (mapped.has(name)) {
    labels.set(name, { name, color: JIRA_CATEGORY_COLORS[category] ?? null });
  }
  return { labels: [...labels.values()], ignoredLabels: [...ignored] };
}

function assigneesOf(value: unknown): IssueAssignee[] {
  const name = text(field(value, 'displayName'));
  return name === '' ? [] : [{ login: name, name }];
}

interface Events {
  labelEvents: LabelEvent[];
  stateEvents: StateEvent[];
}

function stateEventOf(
  change: StatusChange,
  done: (id: string) => boolean,
): StateEvent[] {
  const leavesDone = done(change.from.id);
  const entersDone = done(change.to.id);
  if (entersDone && !leavesDone) return [{ state: 'closed', at: change.at }];
  if (leavesDone && !entersDone) return [{ state: 'reopened', at: change.at }];
  return [];
}

function eventsOf(
  node: JiraTicketNode,
  changes: readonly StatusChange[],
  { mapped, categories, names }: JiraTicketContext,
): Events {
  const done = (id: string) => categories.get(id) === JIRA_DONE;
  const nameOf = (status: { id: string; name: string }) =>
    names.get(status.id) ?? status.name;
  const [oldest] = changes;
  const firstName =
    oldest === undefined ? node.status.name : nameOf(oldest.from);
  const firstDone =
    oldest === undefined
      ? node.status.category === JIRA_DONE
      : done(oldest.from.id);
  const at = node.createdAt;
  const labelEvents: LabelEvent[] = mapped.has(firstName)
    ? [{ label: firstName, added: true, at }]
    : [];
  const stateEvents: StateEvent[] = firstDone ? [{ state: 'closed', at }] : [];
  for (const change of changes) {
    const from = nameOf(change.from);
    const to = nameOf(change.to);
    if (mapped.has(from)) {
      labelEvents.push({ label: from, added: false, at: change.at });
    }
    if (mapped.has(to)) {
      labelEvents.push({ label: to, added: true, at: change.at });
    }
    stateEvents.push(...stateEventOf(change, done));
  }
  return { labelEvents, stateEvents };
}

export function jiraTicket(
  node: JiraTicketNode,
  changes: readonly StatusChange[],
  context: JiraTicketContext,
): TicketRecord {
  const { fields, createdAt } = node;
  const updatedAt = time(fields['updated']) ?? createdAt;
  const closed = node.status.category === JIRA_DONE;
  const events = eventsOf(node, changes, context);
  return {
    ref: node.key,
    number: null,
    title: text(fields['summary']),
    state: closed ? 'closed' : 'open',
    ...labelsOf(node, context.mapped),
    url: `${context.site}/browse/${node.key}`,
    createdAt,
    closedAt: closed
      ? (time(fields['statuscategorychangedate']) ?? updatedAt)
      : null,
    updatedAt,
    ...stateOf(events.stateEvents),
    labelEvents: events.labelEvents,
    milestone: fixVersionMilestone(fields['fixVersions']),
    assignees: assigneesOf(fields['assignee']),
  };
}
