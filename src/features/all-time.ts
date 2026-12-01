import type { IssueAccumulator } from './allocate.ts';
import type { FeatureAllTime } from './types.ts';

export function allTimeOf(issue: IssueAccumulator | undefined): FeatureAllTime {
  if (issue === undefined) return { sessions: 0, lastAt: null };
  const sessions = new Set(
    [...issue.threads.values()].map((thread) => thread.sessionId),
  );
  return { sessions: sessions.size, lastAt: issue.lastAt };
}
