import type { Database } from '../db/client.ts';
import { outcomeOf } from '../git-host/query.ts';
import { MERGED_STAGES, loadIssues, mergeTime } from '../stats/autonomy.ts';

export interface CollectedIssue {
  project: string;
  reference: string;
}

export async function collectedIssuesIn(
  db: Database,
  { project, startAt }: { project: string | undefined; startAt: string | null },
): Promise<CollectedIssue[]> {
  const from = startAt === null ? null : Date.parse(startAt);
  const inPeriod = (at: number | null): boolean =>
    at !== null && (from === null || at >= from);
  const found = await loadIssues(db, project, (issue, requests, state) => {
    const { stage } = outcomeOf(issue, requests, state);
    const key = { project: issue.project, reference: issue.ref };
    if (MERGED_STAGES.has(stage)) {
      return inPeriod(mergeTime(requests)) ? key : null;
    }
    if (stage === 'closed') {
      const closedAt = (issue.closedAt ?? issue.updatedAt).getTime();
      return inPeriod(closedAt) ? key : null;
    }
    return key;
  });
  return found.filter((key) => key !== null);
}
