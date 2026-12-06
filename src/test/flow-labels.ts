import { and, eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { gitHostIssue } from '../db/schema.ts';
import type { FakeGitHostData } from '../demo/fake-git-host.ts';
import { fakeIssueCli } from '../demo/fake-git-host-token.ts';
import type { IssueCli, IssueCliResult } from '../git-host/issue-cli.ts';
import type { SandboxTarget } from '../team/host-cli.ts';
import { remoteOfRoot } from './git-host.ts';
import { closed, githubData, merged } from './outcome.ts';

export const ISSUES = 'repos/example-org/example-app/issues';
export const REVIEW = 'agent%3Areview';

export function refused(status: number): IssueCliResult {
  return {
    ok: false,
    failure: status === 403 ? 'forbidden' : 'unreachable',
    status,
    message: `gh: Error (HTTP ${String(status)})`,
  };
}

export function deleteOf(number: number, label = REVIEW): string[] {
  return [
    'api',
    '--method',
    'DELETE',
    `${ISSUES}/${String(number)}/labels/${label}`,
  ];
}

export interface Recorder {
  calls: string[][];
  targets: SandboxTarget[];
  issueCli: (target: SandboxTarget) => IssueCli;
}

export function recorder(
  answers: Record<string, IssueCliResult> = {},
): Recorder {
  const calls: string[][] = [];
  const targets: SandboxTarget[] = [];
  return {
    calls,
    targets,
    issueCli: (target) => {
      targets.push(target);
      const fake = fakeIssueCli(target);
      return async (args, timeoutMs) => {
        calls.push(args);
        return answers[args.at(-1) ?? ''] ?? fake(args, timeoutMs);
      };
    },
  };
}

export async function storedIssue(
  db: Database,
  root: string,
  number: number,
): Promise<typeof gitHostIssue.$inferSelect> {
  const [row] = await db
    .select()
    .from(gitHostIssue)
    .where(
      and(
        eq(gitHostIssue.remote, await remoteOfRoot(db, root)),
        eq(gitHostIssue.number, number),
      ),
    );
  if (row === undefined) throw new Error(`No issue ${String(number)}`);
  return row;
}

export async function labelsOf(
  db: Database,
  root: string,
  number: number,
): Promise<string[]> {
  return (await storedIssue(db, root, number)).labels.map(
    (label) => label.name,
  );
}

export function twoMerged(): FakeGitHostData {
  return githubData(
    [closed(1, 'spec', 'agent:review'), closed(2, 'spec', 'agent:review')],
    [merged(20, [1]), merged(21, [2])],
  );
}
