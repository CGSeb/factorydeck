import type { Database } from '../db/client.ts';
import type { Changes, CodeReader, IssueReader } from './parse.ts';
import { pendingRequests } from './store.ts';

export interface Readers {
  issues: IssueReader;
  code: CodeReader;
}

export async function changesOf(
  db: Database,
  remote: string,
  readers: Readers,
  since: Date | null,
): Promise<Changes> {
  const issues = await readers.issues.issues(since);
  const requests = await readers.code.requests(since);
  if (since === null) return { issues, requests };
  const updated = new Set(requests.map((request) => request.number));
  const pending = (await pendingRequests(db, remote)).filter(
    (number) => !updated.has(number),
  );
  return {
    issues,
    requests: [...requests, ...(await readers.code.pendingRequests(pending))],
  };
}
