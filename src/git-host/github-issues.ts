import type { RunCli } from './command.ts';
import { assigneesOf } from './assignees.ts';
import { numberBlockers } from './blockers.ts';
import { githubBlockers } from './github-blockers.ts';
import { rereadFrom, searchAll } from './github-search.ts';
import { type IssueTimeline, issueTimelines } from './github-timeline.ts';
import { stateOf } from './state-events.ts';
import {
  type IssueReader,
  type Json,
  PAGE_SIZE,
  byId,
  byNumber,
  field,
  labelColor,
  list,
  objects,
  positive,
  requiredTime,
  text,
  time,
} from './parse.ts';
import type { IssueLabel, IssueRecord, MilestoneRecord } from './types.ts';

const ISSUE_FIELDS =
  'number,title,state,labels,url,createdAt,closedAt,updatedAt,milestone,assignees';

function labelsOf(value: unknown): IssueLabel[] {
  return list(value).flatMap((label) => {
    const name = text(label['name']);
    return name === '' ? [] : [{ name, color: labelColor(label['color']) }];
  });
}

export function githubIssue(
  row: Json,
  now: string,
  timelines: ReadonlyMap<number, IssueTimeline> = new Map(),
): IssueRecord | undefined {
  const number = positive(row['number']);
  if (number === undefined) return undefined;
  const createdAt = requiredTime(row['createdAt'], now);
  return {
    number,
    title: text(row['title']),
    state: text(row['state']).toUpperCase() === 'CLOSED' ? 'closed' : 'open',
    labels: labelsOf(row['labels']),
    url: text(row['url']),
    createdAt,
    closedAt: time(row['closedAt']),
    updatedAt: requiredTime(row['updatedAt'], createdAt),
    ...stateOf(timelines.get(number)?.stateEvents ?? []),
    labelEvents: timelines.get(number)?.labelEvents ?? [],
    milestone: positive(field(row['milestone'], 'number')) ?? null,
    assignees: assigneesOf(row['assignees'], 'login'),
  };
}

export function githubMilestone(row: Json): MilestoneRecord | undefined {
  const id = positive(row['number']);
  if (id === undefined) return undefined;
  return {
    id,
    title: text(row['title']),
    state: text(row['state']).toLowerCase() === 'closed' ? 'closed' : 'open',
    dueOn: time(row['due_on'])?.slice(0, 10) ?? null,
  };
}

async function milestonesOf(
  run: RunCli,
  repository: string,
): Promise<MilestoneRecord[]> {
  const rows: Json[] = [];
  for (let page = 1; ; page += 1) {
    const query = new URLSearchParams({
      state: 'all',
      per_page: String(PAGE_SIZE),
      page: String(page),
    });
    const found = objects(
      await run(['api', `repos/${repository}/milestones?${query.toString()}`]),
      'milestones',
    );
    rows.push(...found);
    if (found.length < PAGE_SIZE) break;
  }
  return byId(rows.flatMap((row) => githubMilestone(row) ?? []));
}

export function githubIssueReader(
  run: RunCli,
  repository: string,
  now: () => string = () => new Date().toISOString(),
): IssueReader {
  return {
    issues: async (since) => {
      const at = now();
      const from = rereadFrom(since);
      const rows = await searchAll(
        { run, repository, kind: 'issue', fields: ISSUE_FIELDS },
        from,
      );
      const timelines =
        rows.length === 0
          ? new Map<number, IssueTimeline>()
          : await issueTimelines(run, repository, from);
      return byNumber(
        rows.flatMap((row) => githubIssue(row, at, timelines) ?? []),
      );
    },
    milestones: () => milestonesOf(run, repository),
    blockers: async (read) =>
      numberBlockers(
        await githubBlockers(run, repository, {
          ...read,
          since: rereadFrom(read.since),
        }),
      ),
  };
}
