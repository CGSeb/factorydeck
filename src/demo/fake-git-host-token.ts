import { appendFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { project, rootRemote } from '../db/schema.ts';
import { knownGitHost } from '../team/git-host-token.ts';
import { secretKey, encryptSecret } from '../team/token-cipher.ts';
import {
  type FakeGitHostData,
  FakeGitHostSchema,
  fakeFactoryAnswer,
  fakeGitHostCommands,
  fakeGitHostToken,
} from './fake-git-host.ts';
import {
  CLI_OF,
  type HostCliFailure,
  type HostCliResult,
  type RunHostCli,
  type SandboxTarget,
  httpStatus,
} from '../team/host-cli.ts';
import type { IssueCli, IssueCliResult } from '../git-host/issue-cli.ts';
import { type RunCli, firstLine, withHostname } from '../git-host/command.ts';
import { fakeCliAnswer } from './fake-git-host-answer.ts';

export const FAKE_SECRET_KEY = Buffer.alloc(32, 7).toString('base64');

async function fakeData(path: string): Promise<FakeGitHostData | undefined> {
  try {
    return FakeGitHostSchema.parse(JSON.parse(await readFile(path, 'utf8')));
  } catch {
    return undefined;
  }
}

export const fakeHostCli: RunHostCli = async ({
  token,
  args,
  raw,
}): Promise<HostCliResult> => {
  const data = await fakeData(token);
  if (data === undefined) return { ok: false, failure: 'unauthorized' };
  if (data.log !== undefined) {
    await appendFile(
      data.log,
      `${JSON.stringify({ args, cwd: tmpdir(), factory: true })}\n`,
    );
  }
  const answer = fakeFactoryAnswer(data, dirname(dirname(token)), args);
  if (answer?.status !== 200) return { ok: false, failure: 'not-found' };
  return {
    ok: true,
    value: raw === true ? answer.text : (JSON.parse(answer.text) as unknown),
  };
};

export async function fakeCollection(): Promise<{
  secretKey: ReturnType<typeof secretKey>;
  hostCli: { commands: Record<FakeGitHostData['host'], string> };
  runHostCli: RunHostCli;
}> {
  return {
    secretKey: secretKey(FAKE_SECRET_KEY),
    hostCli: { commands: await fakeGitHostCommands() },
    runHostCli: fakeHostCli,
  };
}

/** Answers the reading calls of a collection like the spawned fake CLI, in this process. */
export function fakeReaderCli(target: SandboxTarget): RunCli {
  const cli = CLI_OF[target.gitHost];
  return async (args) => {
    const data = await fakeData(target.token);
    if (data === undefined) throw new Error('Bad credentials (HTTP 401)');
    const given = withHostname(args, target.host);
    if (data.log !== undefined) {
      await appendFile(
        data.log,
        `${JSON.stringify({ args: given, cwd: tmpdir(), factory: false, token: target.token })}\n`,
      );
    }
    const answer = fakeCliAnswer(data, dirname(dirname(target.token)), given);
    if ('hang' in answer) {
      throw new Error(`${cli} hangs: only the spawned fake CLI can time out`);
    }
    if (answer.code !== 0) {
      throw new Error(
        firstLine(answer.stderr) || `${cli} failed with exit code 1`,
      );
    }
    return JSON.parse(answer.stdout) as unknown;
  };
}

function refusal(stderr: string): IssueCliResult {
  const status = httpStatus(stderr);
  const failures: Record<number, HostCliFailure> = {
    401: 'unauthorized',
    403: 'forbidden',
    404: 'not-found',
  };
  return {
    ok: false,
    failure:
      (status === undefined ? undefined : failures[status]) ?? 'unreachable',
    status,
    message: firstLine(stderr),
  };
}

export function fakeIssueCli(target: SandboxTarget): IssueCli {
  return async (args) => {
    const data = await fakeData(target.token);
    if (data === undefined) return refusal('Bad credentials (HTTP 401)');
    const given = withHostname(args, target.host);
    if (data.log !== undefined) {
      await appendFile(
        data.log,
        `${JSON.stringify({ args: given, cwd: tmpdir(), factory: false, token: target.token })}\n`,
      );
    }
    const answer = fakeCliAnswer(data, dirname(dirname(target.token)), given);
    if ('hang' in answer) {
      return {
        ok: false,
        failure: 'unreachable',
        status: undefined,
        message: '',
        timedOut: true,
      };
    }
    if (answer.code !== 0) return refusal(answer.stderr);
    return { ok: true, value: JSON.parse(answer.stdout) as unknown };
  };
}

/**
 * Collection options that answer every git host call in this process, logging each call like the
 * spawned fake CLI does. Every test uses it, except those of what only a real process shows (a missing
 * CLI, a timeout, the environment and token given to the CLI), which use {@link fakeCollection} and
 * `SPAWNED_CLI_TIMEOUT_MS`.
 */
export function fakeCollectionInProcess(): {
  secretKey: ReturnType<typeof secretKey>;
  runHostCli: RunHostCli;
  readerCli: (target: SandboxTarget) => RunCli;
  issueCli: (target: SandboxTarget) => IssueCli;
} {
  return {
    secretKey: secretKey(FAKE_SECRET_KEY),
    runHostCli: fakeHostCli,
    readerCli: fakeReaderCli,
    issueCli: fakeIssueCli,
  };
}

export async function giveFakeToken(db: Database, root: string): Promise<void> {
  const data = FakeGitHostSchema.parse(
    JSON.parse(await readFile(fakeGitHostToken(root), 'utf8')),
  );
  const [linked] = await db
    .select({ id: project.id, remote: project.remote })
    .from(rootRemote)
    .innerJoin(project, eq(project.remote, rootRemote.remote))
    .where(eq(rootRemote.root, root));
  if (linked === undefined) throw new Error(`No project for ${root}`);
  const repository = data.repository.toLowerCase();
  const remote = linked.remote.endsWith(`/${repository}`)
    ? linked.remote
    : `${data.host}-${String(linked.id)}.example.test/${repository}`;
  await db
    .update(rootRemote)
    .set({ remote })
    .where(eq(rootRemote.remote, linked.remote));
  await db
    .update(project)
    .set({
      remote,
      gitHost: knownGitHost(remote) === undefined ? data.host : null,
      tokenCiphertext: encryptSecret(
        Buffer.from(FAKE_SECRET_KEY, 'base64'),
        { kind: 'project', projectId: linked.id },
        fakeGitHostToken(root),
      ),
    })
    .where(eq(project.id, linked.id));
}
