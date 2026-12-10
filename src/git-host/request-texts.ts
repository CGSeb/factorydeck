import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { gitHostRequest, project } from '../db/schema.ts';
import type { ReportText } from './types.ts';

const { reportTexts: _reportTexts, ...storedRequestColumns } =
  getTableColumns(gitHostRequest);

export { storedRequestColumns };

export type ReportTexts = ReadonlyMap<number, readonly ReportText[]>;

export async function closingReportTexts(
  db: Database,
  slug: string,
  ref: string,
): Promise<ReportTexts> {
  const rows = await db
    .select({
      number: gitHostRequest.number,
      reportTexts: gitHostRequest.reportTexts,
    })
    .from(gitHostRequest)
    .innerJoin(project, eq(project.remote, gitHostRequest.remote))
    .where(
      and(
        eq(project.slug, slug),
        sql`${gitHostRequest.closes} @> ${JSON.stringify([ref])}::jsonb`,
      ),
    );
  return new Map(rows.map((row) => [row.number, row.reportTexts]));
}

export function withTexts<T extends { number: number }>(
  requests: readonly T[],
  texts: ReportTexts | null,
): (T & { texts?: readonly ReportText[] })[] {
  return texts === null
    ? [...requests]
    : requests.map((request) => ({
        ...request,
        texts: texts.get(request.number) ?? [],
      }));
}
