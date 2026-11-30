import { and, isNotNull } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { projectGitHost, projectSession } from '../db/schema.ts';
import { remotesNotAdded } from '../team/pending-remotes.ts';
import { projectNames } from './names.ts';
import type { FactoryStatus } from './types.ts';

export async function factoryStatus(db: Database): Promise<FactoryStatus> {
  const [names, bugs, belonging, notAdded] = await Promise.all([
    projectNames(db),
    db
      .select({ project: projectGitHost.project })
      .from(projectGitHost)
      .where(
        and(
          isNotNull(projectGitHost.bugLabel),
          isNotNull(projectGitHost.syncedFrom),
        ),
      )
      .orderBy(projectGitHost.project),
    db.select({ id: projectSession.id }).from(projectSession).limit(1),
    remotesNotAdded(db),
  ]);
  return {
    hasSessions: belonging.length > 0,
    pendingRemoteCount: notAdded.pendingRemotes.length,
    projects: names.options(),
    bugTickets: bugs.map((row) => row.project),
  };
}
