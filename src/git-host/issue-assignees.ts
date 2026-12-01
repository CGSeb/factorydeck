import { eq, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { gitHostIssue, project } from '../db/schema.ts';
import { MAX_ASSIGNEES, compareAssignees } from './assignees.ts';
import type { IssueAssignee, WorkItemIssue } from './types.ts';

export type AssigneeLookup = (key: {
  project: string;
  number: number;
}) => IssueAssignee[];

export async function lookupAssignees(
  db: Database,
  keys: readonly { project: string; number: number }[],
): Promise<AssigneeLookup> {
  if (keys.length === 0) return () => [];
  const rows = await db
    .select({
      project: project.slug,
      number: gitHostIssue.number,
      assignees: gitHostIssue.assignees,
    })
    .from(gitHostIssue)
    .innerJoin(project, eq(project.remote, gitHostIssue.remote))
    .where(
      sql`(${project.slug}, ${gitHostIssue.number}) in (${sql.join(
        keys.map((key) => sql`(${key.project}, ${key.number})`),
        sql`, `,
      )})`,
    );
  const found = new Map(
    rows.map((row) => [
      `${String(row.number)} ${row.project}`,
      row.assignees
        .map(({ login, name }) => ({ login, name }))
        .sort(compareAssignees)
        .slice(0, MAX_ASSIGNEES),
    ]),
  );
  return ({ project: slug, number }) =>
    found.get(`${String(number)} ${slug}`) ?? [];
}

export function foundAssignees(
  lookup: AssigneeLookup,
  key: { project: string; number: number },
  issue: WorkItemIssue,
): IssueAssignee[] {
  return issue.status === 'found' ? lookup(key) : [];
}
