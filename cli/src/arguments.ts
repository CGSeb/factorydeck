import { parseArgs } from 'node:util';
import type { DashboardAction } from './dashboard.ts';
import { type CommandName, isCommand } from './help.ts';
import { HOOKS_ACTIONS, type HooksAction } from './hooks/hooks.ts';
import { invalidServerUrl, serverOrigin } from './origin.ts';
import { type RunnerChoices, runnerOptions } from './runner/options.ts';
import { SCHEDULE_ACTIONS, type ScheduleAction } from './schedule/schedule.ts';

type ActionCommand = 'hooks' | 'schedule';
type SubCommand = ActionCommand | 'runner' | 'dashboard';

export type Parsed =
  | { kind: 'help'; command: CommandName | undefined }
  | { kind: 'version' }
  | {
      kind: 'run';
      command: Exclude<CommandName, SubCommand>;
      origin: string | undefined;
    }
  | ({ kind: 'runner'; origin: string | undefined } & RunnerChoices)
  | { kind: 'hooks'; action: HooksAction }
  | { kind: 'schedule'; action: ScheduleAction }
  | { kind: 'dashboard'; action: DashboardAction }
  | { kind: 'usage'; command: CommandName | undefined; message: string };

const KNOWN_OPTIONS = new Set(['help', 'server', 'version']);
const RUNNER_OPTIONS = new Set(['slots', 'label', 'agent']);

interface Raw {
  values: Record<string, string | boolean | (string | boolean)[] | undefined>;
  positionals: string[];
}

function read(argv: string[]): Raw {
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      help: { type: 'boolean', short: 'h' },
      server: { type: 'string' },
      version: { type: 'boolean', short: 'v' },
      slots: { type: 'string', multiple: true },
      label: { type: 'string', multiple: true },
      agent: { type: 'string', multiple: true },
    },
    allowPositionals: true,
    strict: false,
  });
  return { values: { ...values }, positionals };
}

function known(name: string, command: CommandName | undefined): boolean {
  return (
    KNOWN_OPTIONS.has(name) ||
    (command === 'runner' && RUNNER_OPTIONS.has(name))
  );
}

function optionError(
  { values }: Raw,
  command: CommandName | undefined,
): string | undefined {
  const unknown = Object.keys(values).find((name) => !known(name, command));
  if (unknown !== undefined) {
    return `Unknown option: ${unknown.length === 1 ? '-' : '--'}${unknown}.`;
  }
  if (typeof values['help'] === 'string')
    return 'Option --help takes no value.';
  if (typeof values['version'] === 'string')
    return 'Option --version takes no value.';
  if (values['server'] === true) return 'Option --server needs a URL.';
  return undefined;
}

function takesServerUrl(command: CommandName): boolean {
  return command === 'login' || command === 'logout';
}

type Origin = { origin: string | undefined } | { message: string };

function originOf(url: string | undefined): Origin {
  if (url === undefined) return { origin: undefined };
  const origin = serverOrigin(url);
  return origin === undefined ? { message: invalidServerUrl(url) } : { origin };
}

function serverOf(command: CommandName, raw: Raw): Origin {
  return serverIn(raw.positionals.slice(1), takesServerUrl(command), raw);
}

function serverIn(rest: string[], takesUrl: boolean, raw: Raw): Origin {
  const extra = rest[takesUrl ? 1 : 0];
  if (extra !== undefined) return { message: `Unexpected argument: ${extra}.` };
  const flag = raw.values['server'];
  const fromFlag = originOf(typeof flag === 'string' ? flag : undefined);
  const fromArgument = originOf(rest[0]);
  if ('message' in fromFlag) return fromFlag;
  if ('message' in fromArgument) return fromArgument;
  const { origin: flagged } = fromFlag;
  const { origin: given } = fromArgument;
  if (flagged !== undefined && given !== undefined && flagged !== given) {
    return {
      message: `--server ${flagged} and ${given} name different servers.`,
    };
  }
  return { origin: flagged ?? given };
}

function shownInstead(
  { values }: Raw,
  command: CommandName | undefined,
): Parsed | undefined {
  if (values['version'] === true) return { kind: 'version' };
  if (values['help'] === true) return { kind: 'help', command };
  return undefined;
}

function withoutCommand(raw: Raw): Parsed {
  const flag = raw.values['server'];
  const server = originOf(typeof flag === 'string' ? flag : undefined);
  if ('message' in server) {
    return { kind: 'usage', command: undefined, ...server };
  }
  return (
    shownInstead(raw, undefined) ?? {
      kind: 'usage',
      command: undefined,
      message: '',
    }
  );
}

function actionOf<Action extends string>(
  raw: Raw,
  command: ActionCommand,
  actions: readonly Action[],
): { action: Action } | { shown: Parsed } {
  const usage = (message: string) => ({
    shown: { kind: 'usage' as const, command, message },
  });
  const [, name, extra] = raw.positionals;
  const action = actions.find((item) => item === name);
  if (raw.values['server'] !== undefined) {
    return usage(`Option --server does not apply to ${command}.`);
  }
  if (name !== undefined && action === undefined) {
    return usage(`Unknown ${command} action: ${name}.`);
  }
  if (extra !== undefined) return usage(`Unexpected argument: ${extra}.`);
  const shown = shownInstead(raw, command);
  if (shown !== undefined) return { shown };
  if (action === undefined) {
    return usage(`Missing ${command} action: ${actions.join(' or ')}.`);
  }
  return { action };
}

function hooksOf(raw: Raw): Parsed {
  const parsed = actionOf(raw, 'hooks', HOOKS_ACTIONS);
  return 'shown' in parsed
    ? parsed.shown
    : { kind: 'hooks', action: parsed.action };
}

function scheduleOf(raw: Raw): Parsed {
  const parsed = actionOf(raw, 'schedule', SCHEDULE_ACTIONS);
  return 'shown' in parsed
    ? parsed.shown
    : { kind: 'schedule', action: parsed.action };
}

function runnerOf(raw: Raw): Parsed {
  const usage = (message: string): Parsed => ({
    kind: 'usage',
    command: 'runner',
    message,
  });
  const [, name, ...rest] = raw.positionals;
  if (name !== undefined && name !== 'start') {
    return usage(`Unknown runner action: ${name}.`);
  }
  const options = runnerOptions(
    raw.values['slots'],
    raw.values['label'],
    raw.values['agent'],
  );
  if ('message' in options) return usage(options.message);
  const server = serverIn(rest, true, raw);
  if ('message' in server) return usage(server.message);
  const shown = shownInstead(raw, 'runner');
  if (shown !== undefined) return shown;
  if (name === undefined) return usage('Missing runner action: start.');
  return { kind: 'runner', origin: server.origin, ...options };
}

function dashboardError(raw: Raw): string | undefined {
  const [, name, ...rest] = raw.positionals;
  if (raw.values['server'] !== undefined) {
    return 'Option --server does not apply to dashboard.';
  }
  if (name !== undefined && name !== 'set' && name !== 'unset') {
    return `Unknown dashboard action: ${name}.`;
  }
  const extra = rest[name === 'set' ? 1 : 0];
  if (extra !== undefined) return `Unexpected argument: ${extra}.`;
  return undefined;
}

function dashboardOf(raw: Raw): Parsed {
  const usage = (message: string): Parsed => ({
    kind: 'usage',
    command: 'dashboard',
    message,
  });
  const error = dashboardError(raw);
  if (error !== undefined) return usage(error);
  const [, name, url] = raw.positionals;
  const origin = name === 'set' ? originOf(url) : { origin: undefined };
  if ('message' in origin) return usage(origin.message);
  const shown = shownInstead(raw, 'dashboard');
  if (shown !== undefined) return shown;
  if (name === undefined) {
    return { kind: 'dashboard', action: { name: 'list' } };
  }
  if (name === 'unset') return { kind: 'dashboard', action: { name } };
  if (origin.origin === undefined) return usage('Missing server URL.');
  return { kind: 'dashboard', action: { name: 'set', origin: origin.origin } };
}

const ACTION_PARSERS: Record<SubCommand, (raw: Raw) => Parsed> = {
  hooks: hooksOf,
  schedule: scheduleOf,
  runner: runnerOf,
  dashboard: dashboardOf,
};

function takesAction(command: CommandName): command is SubCommand {
  return command in ACTION_PARSERS;
}

export function parseArguments(argv: string[]): Parsed {
  const raw = read(argv);
  const name = raw.positionals[0];
  const command = name !== undefined && isCommand(name) ? name : undefined;
  const optionMessage = optionError(raw, command);
  if (optionMessage !== undefined) {
    return { kind: 'usage', command, message: optionMessage };
  }
  if (name !== undefined && command === undefined) {
    return { kind: 'usage', command, message: `Unknown command: ${name}.` };
  }
  if (command === undefined) return withoutCommand(raw);
  if (takesAction(command)) return ACTION_PARSERS[command](raw);
  const server = serverOf(command, raw);
  if ('message' in server) return { kind: 'usage', command, ...server };
  const shown = shownInstead(raw, command);
  if (shown !== undefined) return shown;
  if (takesServerUrl(command) && server.origin === undefined) {
    return { kind: 'usage', command, message: 'Missing server URL.' };
  }
  return { kind: 'run', command, origin: server.origin };
}
