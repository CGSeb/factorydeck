import type { Database } from '../db/client.ts';
import { loadIssues } from '../stats/autonomy.ts';
import { waitingFacts } from '../stats/waiting.ts';

export async function yourMoveCount(
  db: Database,
  project: string | undefined,
): Promise<number> {
  const facts = await loadIssues(db, project, waitingFacts);
  return facts.filter((fact) => fact !== null).length;
}
