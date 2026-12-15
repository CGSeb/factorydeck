import { inIssueKeys } from '../db/issue-keys.ts';
import { and, inArray, isNotNull } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { numberOf } from '../issues/reference.ts';
import { projectIssue, projectGitHost } from '../db/schema.ts';
import { type IssueKind, kindOf } from './kind.ts';
import type { WorkItemIssue } from './types.ts';

export interface WorkItemKey {
  project: string;
  reference: string | null;
}

export type IssueLookup = (key: WorkItemKey) => WorkItemIssue | null;

interface WorkItem {
  issue: WorkItemIssue | null;
  kind: IssueKind | null;
}

const NO_WORK_ITEM: WorkItem = { issue: null, kind: null };

interface CollectedIssue {
  title: string;
  url: string;
  labels: readonly { name: string }[];
}

function workItemFrom(
  reference: string,
  bugLabel: string | null | undefined,
  issue: CollectedIssue | undefined,
): WorkItem {
  if (
    bugLabel === undefined ||
    (issue === undefined && numberOf(reference) === null)
  ) {
    return { issue: { status: 'not-collected' }, kind: null };
  }
  return issue === undefined
    ? { issue: { status: 'not-found' }, kind: null }
    : {
        issue: { status: 'found', title: issue.title, url: issue.url },
        kind: kindOf(issue, bugLabel),
      };
}

async function lookupWorkItems(
  db: Database,
  keys: readonly WorkItemKey[],
): Promise<(key: WorkItemKey) => WorkItem> {
  const wanted = keys.flatMap((key) => {
    const ref = key.reference;
    return ref === null ? [] : [{ project: key.project, ref }];
  });
  const projects = [...new Set(wanted.map((key) => key.project))];
  if (projects.length === 0) return () => NO_WORK_ITEM;
  const [collected, issues] = await Promise.all([
    db
      .select({
        project: projectGitHost.project,
        bugLabel: projectGitHost.bugLabel,
      })
      .from(projectGitHost)
      .where(
        and(
          inArray(projectGitHost.project, projects),
          isNotNull(projectGitHost.syncedFrom),
        ),
      ),
    db
      .select({
        project: projectIssue.project,
        ref: projectIssue.ref,
        title: projectIssue.title,
        url: projectIssue.url,
        labels: projectIssue.labels,
      })
      .from(projectIssue)
      .where(
        inIssueKeys(
          projectIssue.project,
          projectIssue.ref,
          wanted.map((key) => ({ project: key.project, reference: key.ref })),
        ),
      ),
  ]);
  const done = new Map(collected.map((row) => [row.project, row.bugLabel]));
  const found = new Map(
    issues.map((row) => [`${row.ref} ${row.project}`, row]),
  );
  return ({ project, reference }) =>
    reference === null
      ? NO_WORK_ITEM
      : workItemFrom(
          reference,
          done.get(project),
          found.get(`${reference} ${project}`),
        );
}

export async function lookupIssues(
  db: Database,
  keys: readonly WorkItemKey[],
): Promise<IssueLookup> {
  const workItemOf = await lookupWorkItems(db, keys);
  return (key) => workItemOf(key).issue;
}

export async function withIssues<
  T extends { workItemReference: string | null },
>(
  db: Database,
  rows: T[],
  projectOf: (row: T) => string,
): Promise<(T & WorkItem)[]> {
  const keys = rows.map((row) => ({
    project: projectOf(row),
    reference: row.workItemReference,
  }));
  const workItemOf = await lookupWorkItems(db, keys);
  return rows.map((row, index) => ({
    ...row,
    ...workItemOf(keys[index] ?? { project: '', reference: null }),
  }));
}
