import { and, eq, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { referenceOf } from '../issues/reference.ts';
import { gitHostIssue, gitHostMilestone, project } from '../db/schema.ts';
import type {
  GitHostMilestone,
  MilestoneState,
  WorkItemIssue,
} from './types.ts';

export const NO_MILESTONE = 'none';

export interface MilestoneCount extends GitHostMilestone {
  issues: number;
}

export type MilestoneLookup = (key: {
  project: string;
  number: number;
}) => GitHostMilestone | null;

function milestoneState(value: string): MilestoneState {
  return value === 'closed' ? 'closed' : 'open';
}

export async function lookupMilestones(
  db: Database,
  keys: readonly { project: string; number: number }[],
): Promise<MilestoneLookup> {
  if (keys.length === 0) return () => null;
  const rows = await db
    .select({
      project: project.slug,
      ref: gitHostIssue.ref,
      title: gitHostMilestone.title,
      state: gitHostMilestone.state,
      dueOn: gitHostMilestone.dueOn,
    })
    .from(gitHostIssue)
    .innerJoin(project, eq(project.remote, gitHostIssue.remote))
    .innerJoin(
      gitHostMilestone,
      and(
        eq(gitHostMilestone.remote, gitHostIssue.remote),
        eq(gitHostMilestone.id, gitHostIssue.milestone),
      ),
    )
    .where(
      sql`(${project.slug}, ${gitHostIssue.ref}) in (${sql.join(
        keys.map((key) => sql`(${key.project}, ${referenceOf(key.number)})`),
        sql`, `,
      )})`,
    );
  const found = new Map(
    rows.map((row) => [
      `${row.ref} ${row.project}`,
      { title: row.title, state: milestoneState(row.state), dueOn: row.dueOn },
    ]),
  );
  return ({ project: slug, number }) =>
    found.get(`${referenceOf(number)} ${slug}`) ?? null;
}

export async function projectMilestones(
  db: Database,
  slug: string | undefined,
): Promise<GitHostMilestone[]> {
  const rows = await db
    .select({
      title: gitHostMilestone.title,
      state: gitHostMilestone.state,
      dueOn: gitHostMilestone.dueOn,
    })
    .from(gitHostMilestone)
    .innerJoin(project, eq(project.remote, gitHostMilestone.remote))
    .where(slug === undefined ? undefined : eq(project.slug, slug));
  return rows.map((row) => ({ ...row, state: milestoneState(row.state) }));
}

function earliest(dates: readonly (string | null)[]): string | null {
  return (
    dates
      .filter((date) => date !== null)
      .sort()
      .at(0) ?? null
  );
}

function merged(milestones: readonly GitHostMilestone[]): GitHostMilestone[] {
  const byTitle = new Map<string, GitHostMilestone[]>();
  for (const milestone of milestones) {
    byTitle.set(milestone.title, [
      ...(byTitle.get(milestone.title) ?? []),
      milestone,
    ]);
  }
  return [...byTitle].map(([title, shared]) => {
    const open = shared.filter((milestone) => milestone.state === 'open');
    return {
      title,
      state: open.length > 0 ? 'open' : 'closed',
      dueOn: earliest((open.length > 0 ? open : shared).map((m) => m.dueOn)),
    };
  });
}

const titleOrder = new Intl.Collator('en', {
  numeric: true,
  sensitivity: 'accent',
});

function compareTitles(left: string, right: string): number {
  return (
    titleOrder.compare(left, right) ||
    (left < right ? -1 : left > right ? 1 : 0)
  );
}

function compareDue(
  left: string | null,
  right: string | null,
  direction: 1 | -1,
): number {
  if (left === right) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return left < right ? -direction : direction;
}

export function compareMilestones(
  left: GitHostMilestone,
  right: GitHostMilestone,
): number {
  if (left.state !== right.state) return left.state === 'open' ? -1 : 1;
  return (
    compareDue(left.dueOn, right.dueOn, left.state === 'open' ? 1 : -1) ||
    compareTitles(left.title, right.title)
  );
}

export function milestoneCounts(
  milestones: readonly GitHostMilestone[],
  issues: readonly { milestone: GitHostMilestone | null }[],
): MilestoneCount[] {
  const counts = new Map<string, number>();
  for (const { milestone } of issues) {
    if (milestone === null) continue;
    counts.set(milestone.title, (counts.get(milestone.title) ?? 0) + 1);
  }
  return merged(milestones)
    .sort(compareMilestones)
    .map((milestone) => ({
      ...milestone,
      issues: counts.get(milestone.title) ?? 0,
    }));
}

export function milestoneFilter(value: string | undefined): string | undefined {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? undefined : trimmed;
}

export function foundMilestone(
  lookup: MilestoneLookup,
  key: { project: string; number: number },
  issue: WorkItemIssue,
): GitHostMilestone | null {
  return issue.status === 'found' ? lookup(key) : null;
}

export function matchesMilestone(
  row: { issue: WorkItemIssue; milestone: GitHostMilestone | null },
  filter: string,
): boolean {
  if (row.issue.status !== 'found') return false;
  if (filter === NO_MILESTONE) return row.milestone === null;
  return row.milestone?.title === filter;
}
