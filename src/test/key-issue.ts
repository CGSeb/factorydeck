import type { Database } from '../db/client.ts';
import { gitHostIssue } from '../db/schema.ts';
import { START } from './auth-app.ts';

export async function addKeyIssue(
  db: Database,
  remote: string,
  ref: string,
  labels: string[] = [],
): Promise<void> {
  await db.insert(gitHostIssue).values({
    remote,
    ref,
    number: null,
    title: `Key ${ref}`,
    state: 'open',
    labels: labels.map((name) => ({ name, color: null })),
    url: `https://tracker.example/${ref}`,
    createdAt: START,
    updatedAt: START,
  });
}
