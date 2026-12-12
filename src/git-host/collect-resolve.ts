import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { defaultGitHostToken, project } from '../db/schema.ts';
import { resolveToken } from '../github-app/project-token.ts';
import type { GithubAppTokens } from '../github-app/service.ts';
import {
  type StoredToken,
  defaultTokenColumns,
  defaultTokenOfProject,
} from '../team/effective-token.ts';
import { gitHostOf } from '../team/git-host-token.ts';
import type { GitHostKind } from '../team/host-cli.ts';
import type { Target } from './collect-targets.ts';
import type { MissingToken } from './types.ts';

export interface TokenProject {
  id: number;
  slug: string;
  name: string;
  remote: string;
  gitHost: GitHostKind;
  token: StoredToken;
  tokenRemovals: number;
  trackerChanges: number;
}

export interface UnknownHost {
  slug: string;
  name: string;
  remote: string;
  gitHost: null;
  tokenRemovals: number;
}

type Resolved = TokenProject | UnknownHost | { missing: MissingToken };

export async function resolve(
  db: Database,
  { id, slug, name }: Target,
  app?: GithubAppTokens,
): Promise<Resolved | undefined> {
  const [row] = await db
    .select({
      remote: project.remote,
      storedGitHost: project.gitHost,
      ciphertext: project.tokenCiphertext,
      tokenRemovals: project.tokenRemovals,
      trackerChanges: project.trackerChanges,
      ...defaultTokenColumns,
    })
    .from(project)
    .leftJoin(defaultGitHostToken, defaultTokenOfProject)
    .where(eq(project.id, id));
  if (row === undefined) return undefined;
  const { remote, tokenRemovals, trackerChanges } = row;
  const token = await resolveToken(db, { id, ...row }, app);
  if (token === undefined) return { missing: { project: slug, name } };
  const gitHost = gitHostOf(remote, row.storedGitHost);
  if (gitHost === null) return { slug, name, remote, gitHost, tokenRemovals };
  return {
    id,
    slug,
    name,
    remote,
    gitHost,
    token,
    tokenRemovals,
    trackerChanges,
  };
}
