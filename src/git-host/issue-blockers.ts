import { eq, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { gitHostIssue, project } from '../db/schema.ts';
import { compareReferences, numberOf } from '../issues/reference.ts';
import { lookupOutcomes } from './query.ts';
import type { IssueBlocker, IssueStage, WorkItemIssue } from './types.ts';

export type BlockerLookup = (key: {
  project: string;
  reference: string;
}) => IssueBlocker[];

type Key = { project: string; reference: string };

const MERGED_STAGES: ReadonlySet<IssueStage> = new Set([
  'merged',
  'merged-by-person',
  'merged-after-person',
]);

function blockerState(stage: IssueStage): 'open' | 'merged' | 'closed' {
  if (MERGED_STAGES.has(stage)) return 'merged';
  return stage === 'closed' ? 'closed' : 'open';
}

function keyOf({ project: slug, reference }: Key): string {
  return `${reference} ${slug}`;
}

function sortedReferences(references: readonly string[]): string[] {
  return [...new Set(references)].sort(compareReferences);
}

async function storedBlockers(
  db: Database,
  keys: readonly Key[],
): Promise<Map<string, string[]>> {
  const rows = await db
    .select({
      project: project.slug,
      ref: gitHostIssue.ref,
      blockedBy: gitHostIssue.blockedBy,
    })
    .from(gitHostIssue)
    .innerJoin(project, eq(project.remote, gitHostIssue.remote))
    .where(
      sql`(${project.slug}, ${gitHostIssue.ref}) in (${sql.join(
        keys.map((key) => sql`(${key.project}, ${key.reference})`),
        sql`, `,
      )})`,
    );
  return new Map(
    rows.map((row) => [
      `${row.ref} ${row.project}`,
      sortedReferences(row.blockedBy),
    ]),
  );
}

export async function lookupBlockers(
  db: Database,
  keys: readonly Key[],
): Promise<BlockerLookup> {
  if (keys.length === 0) return () => [];
  const stored = await storedBlockers(db, keys);
  const blockerKeys = new Map<string, Key>();
  for (const key of keys) {
    for (const reference of stored.get(keyOf(key)) ?? []) {
      const blocker = { project: key.project, reference };
      blockerKeys.set(keyOf(blocker), blocker);
    }
  }
  if (blockerKeys.size === 0) return () => [];
  const outcomeOf = await lookupOutcomes(db, [...blockerKeys.values()]);
  return (key) =>
    (stored.get(keyOf(key)) ?? []).map((reference): IssueBlocker => {
      const number = numberOf(reference);
      const { issue, outcome } = outcomeOf({ project: key.project, reference });
      if (issue.status !== 'found' || outcome === null) {
        return {
          number,
          reference,
          title: null,
          state: 'unknown',
          stage: null,
        };
      }
      return {
        number,
        reference,
        title: issue.title,
        state: blockerState(outcome.stage),
        stage: outcome.stage,
      };
    });
}

export function foundBlockers(
  lookup: BlockerLookup,
  key: Key,
  issue: WorkItemIssue,
): IssueBlocker[] {
  return issue.status === 'found' ? lookup(key) : [];
}
