import { isNumberReference } from '../issues/reference-sql.ts';
import { and, count, eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { job, project } from '../db/schema.ts';
import type { JobCounts } from './types.ts';

export async function jobCounts(
  db: Database,
  slug: string | undefined,
): Promise<JobCounts> {
  const [row] = await db
    .select({ running: count() })
    .from(job)
    .innerJoin(project, eq(project.id, job.projectId))
    .where(
      and(
        eq(job.state, 'running'),
        isNumberReference(job.issueRef),
        slug === undefined ? undefined : eq(project.slug, slug),
      ),
    );
  return { running: row?.running ?? 0 };
}
