import type { Database } from '../db/client.ts';
import type { DefaultRemovals, StoredToken } from '../team/effective-token.ts';
import { hostOf, repositoryPathOf } from '../team/git-host-token.ts';
import type { GitHostKind } from '../team/host-cli.ts';
import { firstLine } from './command.ts';
import { type FlowLabelSettings, cleanFlowLabels } from './flow-labels.ts';
import type { IssueCliFactory } from './issue-cli.ts';

export interface CollectedProject {
  slug: string;
  remote: string;
  gitHost: GitHostKind;
  token: StoredToken;
  tokenRemovals: number;
}

export function flowLabelsLine(project: string, message: string): string {
  return `Could not remove flow labels of ${project}: ${message}`;
}

function defaultRemovalsOf(token: StoredToken): DefaultRemovals | undefined {
  return token.source === 'default'
    ? { host: token.host, removals: token.removals }
    : undefined;
}

function withoutToken(message: string, token: string): string {
  return token === '' ? message : message.replaceAll(token, '***');
}

function messageOf(error: unknown): string {
  return (
    firstLine(error instanceof Error ? error.message : String(error)) ||
    'unknown error'
  );
}

export async function cleanAfterCollection(
  db: Database,
  cliOf: IssueCliFactory,
  project: CollectedProject,
  { token, settings }: { token: string; settings: FlowLabelSettings },
): Promise<string[]> {
  const host = hostOf(project.remote);
  let message: string | null;
  try {
    message = await cleanFlowLabels(
      db,
      cliOf({ gitHost: project.gitHost, host, token }),
      {
        remote: project.remote,
        gitHost: project.gitHost,
        host,
        path: repositoryPathOf(project.remote),
        tokenRemovals: project.tokenRemovals,
        defaultRemovals: defaultRemovalsOf(project.token),
      },
      settings,
    );
  } catch (error) {
    message = messageOf(error);
  }
  return message === null
    ? []
    : [flowLabelsLine(project.slug, withoutToken(message, token))];
}
