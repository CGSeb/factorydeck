import type { RunCli } from './command.ts';
import { stateOf } from './state-events.ts';
import { assigneesOf } from './assignees.ts';
import { numberBlockers } from './blockers.ts';
import { gitlabBlockers } from './gitlab-blockers.ts';
import { type Api, gitlabApi, pages, updatedQuery } from './gitlab-api.ts';
import {
  type IssueReader,
  type Json,
  PAGE_SIZE,
  byId,
  byNumber,
  dateOnly,
  field,
  labelColor,
  objects,
  positive,
  requiredTime,
  text,
  time,
} from './parse.ts';
import type {
  IssueLabel,
  IssueRecord,
  LabelEvent,
  MilestoneRecord,
  StateEvent,
} from './types.ts';

type Colors = Map<string, string | null>;

function labelsOf(value: unknown, colors: Colors): IssueLabel[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((label: unknown) => {
    const name = typeof label === 'string' ? label : text(field(label, 'name'));
    if (name === '') return [];
    const own = labelColor(field(label, 'color'));
    return [{ name, color: own ?? colors.get(name) ?? null }];
  });
}

export interface IssueEvents {
  stateEvents: StateEvent[];
  labelEvents: LabelEvent[];
}

export function gitlabIssue(
  row: Json,
  colors: Colors,
  now: string,
  events: ReadonlyMap<number, IssueEvents> = new Map(),
): IssueRecord | undefined {
  const number = positive(row['iid']);
  if (number === undefined) return undefined;
  const createdAt = requiredTime(row['created_at'], now);
  return {
    number,
    title: text(row['title']),
    state: text(row['state']) === 'closed' ? 'closed' : 'open',
    labels: labelsOf(row['labels'], colors),
    url: text(row['web_url']),
    createdAt,
    closedAt: time(row['closed_at']),
    updatedAt: requiredTime(row['updated_at'], createdAt),
    ...stateOf(events.get(number)?.stateEvents ?? []),
    labelEvents: events.get(number)?.labelEvents ?? [],
    milestone: positive(field(row['milestone'], 'id')) ?? null,
    assignees: assigneesOf(row['assignees'], 'username'),
  };
}

export function gitlabMilestone(row: Json): MilestoneRecord | undefined {
  const id = positive(row['id']);
  if (id === undefined) return undefined;
  return {
    id,
    title: text(row['title']),
    state: text(row['state']) === 'closed' ? 'closed' : 'open',
    dueOn: dateOnly(row['due_date']),
  };
}

export function gitlabLabelEvents(rows: readonly Json[]): LabelEvent[] {
  return rows.flatMap((row) => {
    const action = text(row['action']);
    const label = text(field(row['label'], 'name'));
    const at = time(row['created_at']);
    if (label === '' || at === null) return [];
    if (action !== 'add' && action !== 'remove') return [];
    return [{ label, added: action === 'add', at }];
  });
}

export function gitlabStateEvents(rows: readonly Json[]): StateEvent[] {
  return rows.flatMap((row): StateEvent[] => {
    const state = text(row['state']);
    const at = time(row['created_at']);
    if (at === null || (state !== 'closed' && state !== 'reopened')) return [];
    return [{ state, at }];
  });
}

async function labelColors(api: Api): Promise<Colors> {
  const colors: Colors = new Map();
  for (const label of await pages(api, 'labels', new URLSearchParams())) {
    colors.set(text(label['name']), labelColor(label['color']));
  }
  return colors;
}

async function issueEvents(
  api: Api,
  numbers: number[],
): Promise<Map<number, IssueEvents>> {
  const found = new Map<number, IssueEvents>();
  for (const iid of numbers) {
    const states = objects(
      await api.run([
        'api',
        `${api.project}/issues/${String(iid)}/resource_state_events?${new URLSearchParams({ per_page: String(PAGE_SIZE), page: '1' }).toString()}`,
      ]),
      'resource_state_events',
    );
    const labels = await pages(
      api,
      `issues/${String(iid)}/resource_label_events`,
      new URLSearchParams(),
    );
    found.set(iid, {
      stateEvents: gitlabStateEvents(states),
      labelEvents: gitlabLabelEvents(labels),
    });
  }
  return found;
}

export function gitlabIssueReader(
  run: RunCli,
  repository: string,
  now: () => string = () => new Date().toISOString(),
): IssueReader {
  const api = gitlabApi(run, repository, now);
  return {
    issues: async (since) => {
      const rows = await pages(api, 'issues', updatedQuery(since));
      const colors = rows.length > 0 ? await labelColors(api) : new Map();
      const events = await issueEvents(
        api,
        rows.flatMap((row) => positive(row['iid']) ?? []),
      );
      const at = now();
      return byNumber(
        rows.flatMap((row) => gitlabIssue(row, colors, at, events) ?? []),
      );
    },
    milestones: async () =>
      byId(
        (
          await pages(
            api,
            'milestones',
            new URLSearchParams({ include_ancestors: 'true' }),
          )
        ).flatMap((row) => gitlabMilestone(row) ?? []),
      ),
    blockers: async (read) =>
      numberBlockers(await gitlabBlockers(run, repository, read)),
  };
}
