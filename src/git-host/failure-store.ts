import type { Database } from '../db/client.ts';
import { gitHostProject } from '../db/schema.ts';
import {
  type DefaultRemovals,
  sameDefaultRemovals,
} from '../team/effective-token.ts';
import { lockedRemote } from './store.ts';
import type { GitHostName } from './types.ts';

export interface Failure {
  gitHost: GitHostName | null;
  error: string;
  tokenRemovals: number;
  defaultRemovals?: DefaultRemovals;
}

export async function saveFailure(
  db: Database,
  remote: string,
  { gitHost, error, tokenRemovals, defaultRemovals }: Failure,
): Promise<void> {
  await db.transaction(async (tx) => {
    if (!(await lockedRemote(tx, remote, tokenRemovals))) return;
    if (!(await sameDefaultRemovals(tx, defaultRemovals))) return;
    await tx
      .insert(gitHostProject)
      .values({ remote, errorGitHost: gitHost, error })
      .onConflictDoUpdate({
        target: gitHostProject.remote,
        set: { error, errorGitHost: gitHost },
      });
  });
}
