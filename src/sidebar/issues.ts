import type { Database } from '../db/client.ts';
import { kindOf } from '../git-host/kind.ts';
import { outcomeOf } from '../git-host/query.ts';
import { loadIssues } from '../stats/autonomy.ts';
import { waitingFacts } from '../stats/waiting.ts';
import type { IssueCounts, ReadyCounts } from './types.ts';

/** Counts the ready issues and the Your move issues from one load of the project issues. */
export async function issueCounts(
  db: Database,
  project: string | undefined,
): Promise<IssueCounts> {
  const issues = await loadIssues(db, project, (issue, requests, state) => ({
    readyKind:
      outcomeOf(issue, requests, state).stage === 'ready'
        ? kindOf(issue, state.bugLabel)
        : null,
    waiting: waitingFacts(issue, requests, state) !== null,
  }));
  const ready: ReadyCounts = { feature: 0, bug: 0 };
  let yourMove = 0;
  for (const { readyKind, waiting } of issues) {
    if (readyKind !== null) ready[readyKind] += 1;
    if (waiting) yourMove += 1;
  }
  return { ready, yourMove };
}
