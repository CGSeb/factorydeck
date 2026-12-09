import type { Database } from '../db/client.ts';
import type { Changes, CodeReader, IssueReader } from './parse.ts';
import { issueRef, openIssueRefs, pendingRequests } from './store.ts';

export interface Readers {
  issues: IssueReader;
  code: CodeReader;
}

async function removedIssues(
  db: Database,
  remote: string,
  reader: IssueReader,
  read: Changes['issues'],
): Promise<string[] | undefined> {
  if (reader.removedIssues === undefined) return undefined;
  const returned = new Set(read.map(issueRef));
  const open = (await openIssueRefs(db, remote)).filter(
    (ref) => !returned.has(ref),
  );
  return open.length === 0 ? [] : reader.removedIssues(open);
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
  const removed = await removedIssues(db, remote, readers.issues, issues);
  const updated = new Set(requests.map((request) => request.number));
  const pending = (await pendingRequests(db, remote)).filter(
    (number) => !updated.has(number),
  );
  const moved = readers.issues.movedMilestones?.();
  return {
    issues,
    requests: [...requests, ...(await readers.code.pendingRequests(pending))],
    ...(removed === undefined ? {} : { removedIssues: removed }),
    ...(moved === undefined ? {} : { movedMilestones: moved }),
  };
}
