import { type Parsed, parseArguments } from './arguments.ts';
import type { Context } from './context.ts';
import { CredentialsError } from './credentials.ts';
import { dashboard } from './dashboard.ts';
import { COMMAND_HELP, type CommandName, MAIN_HELP } from './help.ts';
import { hooks } from './hooks/hooks.ts';
import { login } from './login.ts';
import { logout } from './logout.ts';
import { HOOK_FLAG, backgroundPush, hookPush } from './push/background.ts';
import { BACKGROUND_FLAG, push } from './push/push.ts';
import { runnerStart } from './runner/start.ts';
import { schedule } from './schedule/schedule.ts';
import { status } from './status.ts';
import { VERSION_LINES } from './version.ts';

export const EXIT_OK = 0;
export const EXIT_FAILURE = 1;
export const EXIT_USAGE = 2;

function helpOf(command: CommandName | undefined): string[] {
  return command === undefined ? MAIN_HELP : COMMAND_HELP[command];
}

function dispatch(
  parsed: Extract<
    Parsed,
    { kind: 'run' | 'hooks' | 'schedule' | 'runner' | 'dashboard' }
  >,
  context: Context,
): Promise<number> {
  if (parsed.kind === 'runner') {
    const { origin, slots, labels, agents } = parsed;
    return runnerStart(origin, { slots, labels }, context, agents);
  }
  if (parsed.kind === 'hooks') return hooks(parsed.action, context);
  if (parsed.kind === 'schedule') return schedule(parsed.action, context);
  if (parsed.kind === 'dashboard') return dashboard(parsed.action, context);
  const { command, origin } = parsed;
  if (command === 'status') return status(origin, context);
  if (command === 'push') return push(origin, context);
  if (origin === undefined) return Promise.resolve(EXIT_USAGE);
  return command === 'login' ? login(origin, context) : logout(origin, context);
}

export async function run(argv: string[], context: Context): Promise<number> {
  if (argv.includes(HOOK_FLAG)) return hookPush(argv, context);
  if (argv.includes(BACKGROUND_FLAG)) return backgroundPush(argv, context);
  const parsed = parseArguments(argv);
  const { output } = context;
  if (parsed.kind === 'version') {
    for (const line of VERSION_LINES) output.out(line);
    return EXIT_OK;
  }
  if (parsed.kind === 'help') {
    for (const line of helpOf(parsed.command)) output.out(line);
    return EXIT_OK;
  }
  if (parsed.kind === 'usage') {
    if (parsed.message !== '') output.err(parsed.message);
    for (const line of helpOf(parsed.command)) output.err(line);
    return EXIT_USAGE;
  }
  try {
    return await dispatch(parsed, context);
  } catch (error) {
    if (!(error instanceof CredentialsError)) throw error;
    output.err(error.message);
    return EXIT_FAILURE;
  }
}
