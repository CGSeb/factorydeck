import { and, eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { gitHostIssue, project } from '../db/schema.ts';
import type { WorkItemIssue } from './types.ts';

export async function issueIgnoredLabels(
  db: Database,
  key: { project: string; reference: string },
  issue: WorkItemIssue,
): Promise<string[]> {
  if (issue.status !== 'found') return [];
  const [row] = await db
    .select({ ignoredLabels: gitHostIssue.ignoredLabels })
    .from(gitHostIssue)
    .innerJoin(project, eq(project.remote, gitHostIssue.remote))
    .where(
      and(eq(project.slug, key.project), eq(gitHostIssue.ref, key.reference)),
    );
  return row?.ignoredLabels ?? [];
}
