import {
  type CommandResult,
  NETWORK_TIMEOUT_MS,
  type SetupContext,
  errorOf,
  value,
} from './context.ts';
import type { SetupState } from './state.ts';

export const NO_TOKEN = 'No git host token: jobs cannot clone or push.';
const GITHUB = 'github.com';
const GITLAB = 'gitlab.com';
const GLAB_HELPER = '!glab auth git-credential';

interface Host {
  kind: 'github' | 'gitlab';
  host: string;
}

export function gitHosts(context: SetupContext): Host[] {
  const { env } = context;
  const hosts: Host[] = [];
  if (value(env, 'GH_TOKEN') !== undefined) {
    hosts.push({ kind: 'github', host: value(env, 'GH_HOST') ?? GITHUB });
  }
  if (value(env, 'GITLAB_TOKEN') !== undefined) {
    hosts.push({ kind: 'gitlab', host: value(env, 'GITLAB_HOST') ?? GITLAB });
  }
  return hosts;
}

function git(context: SetupContext, args: string[]): Promise<CommandResult> {
  return context.run('git', ['config', '--global', ...args]);
}

function helperUrls({ kind, host }: Host): string[] {
  const urls = [`https://${host}`];
  if (kind === 'github' && host === GITHUB) urls.push(`https://gist.${host}`);
  return urls;
}

async function setUpHost(
  context: SetupContext,
  host: Host,
): Promise<string | undefined> {
  if (host.kind === 'github') {
    return errorOf(
      await context.run('gh', ['auth', 'setup-git', '--hostname', host.host], {
        timeoutMs: NETWORK_TIMEOUT_MS,
      }),
    );
  }
  const key = `credential.https://${host.host}.helper`;
  return (
    errorOf(await git(context, ['--replace-all', key, ''])) ??
    errorOf(await git(context, ['--add', key, GLAB_HELPER]))
  );
}

export async function setUpGitHosts(
  context: SetupContext,
  state: SetupState,
  hosts: Host[],
): Promise<void> {
  for (const url of state.credentialHelpers) {
    await git(context, ['--unset-all', `credential.${url}.helper`]);
  }
  state.credentialHelpers = [];
  if (hosts.length === 0) context.out(NO_TOKEN);
  for (const host of hosts) {
    state.credentialHelpers.push(...helperUrls(host));
    const error = await setUpHost(context, host);
    if (error !== undefined) {
      context.out(`Could not set up git for ${host.host}: ${error}`);
    }
  }
}

interface Account {
  name: string;
  email: string;
}

function field(body: object, name: string): string | undefined {
  const found: unknown = Reflect.get(body, name);
  if (typeof found === 'number') return String(found);
  return typeof found === 'string' && found.trim() !== ''
    ? found.trim()
    : undefined;
}

function accountOf(stdout: string, host: Host): Account | undefined {
  let body: unknown;
  try {
    body = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (typeof body !== 'object' || body === null) return undefined;
  const id = field(body, 'id');
  const login = field(body, host.kind === 'github' ? 'login' : 'username');
  if (id === undefined || login === undefined) return undefined;
  const separator = host.kind === 'github' ? '+' : '-';
  return {
    name: field(body, 'name') ?? login,
    email: `${id}${separator}${login}@users.noreply.${host.host}`,
  };
}

async function readAccount(
  context: SetupContext,
  host: Host,
): Promise<Account | { error: string }> {
  const program = host.kind === 'github' ? 'gh' : 'glab';
  const result = await context.run(
    program,
    ['api', 'user', '--hostname', host.host],
    { timeoutMs: NETWORK_TIMEOUT_MS },
  );
  const error = errorOf(result);
  if (error !== undefined) return { error };
  const account =
    'stdout' in result ? accountOf(result.stdout, host) : undefined;
  return account ?? { error: 'the answer is not an account' };
}

export async function setUpIdentity(
  context: SetupContext,
  state: SetupState,
  hosts: Host[],
): Promise<void> {
  const wanted: Record<string, string | undefined> = {
    'user.name': value(context.env, 'GIT_USER_NAME'),
    'user.email': value(context.env, 'GIT_USER_EMAIL'),
  };
  const [first] = hosts;
  const incomplete = Object.values(wanted).includes(undefined);
  if (incomplete && first !== undefined) {
    const account = await readAccount(context, first);
    if ('error' in account) {
      context.out(`Could not read the git host account: ${account.error}`);
    } else {
      wanted['user.name'] ??= account.name;
      wanted['user.email'] ??= account.email;
    }
  }
  const owned: string[] = [];
  for (const [key, given] of Object.entries(wanted)) {
    if (given !== undefined) {
      await git(context, [key, given]);
      owned.push(key);
    } else if (state.identity.includes(key)) {
      await git(context, ['--unset-all', key]);
    }
  }
  state.identity = owned;
}
