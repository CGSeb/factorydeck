import { parseArgs } from 'node:util';
import { type CommandName, isCommand } from './help.ts';
import { HOOKS_ACTIONS, type HooksAction } from './hooks/hooks.ts';
import { invalidServerUrl, serverOrigin } from './origin.ts';

export type Parsed =
  | { kind: 'help'; command: CommandName | undefined }
  | { kind: 'version' }
  | {
      kind: 'run';
      command: Exclude<CommandName, 'hooks'>;
      origin: string | undefined;
    }
  | { kind: 'hooks'; action: HooksAction }
  | { kind: 'usage'; command: CommandName | undefined; message: string };

const KNOWN_OPTIONS = new Set(['help', 'server', 'version']);

interface Raw {
  values: Record<string, string | boolean | undefined>;
  positionals: string[];
}

function read(argv: string[]): Raw {
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      help: { type: 'boolean', short: 'h' },
      server: { type: 'string' },
      version: { type: 'boolean', short: 'v' },
    },
    allowPositionals: true,
    strict: false,
  });
  return { values: { ...values }, positionals };
}

function optionError({ values }: Raw): string | undefined {
  const unknown = Object.keys(values).find((name) => !KNOWN_OPTIONS.has(name));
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
  const rest = raw.positionals.slice(1);
  const takesUrl = takesServerUrl(command);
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

function isHooksAction(name: string): name is HooksAction {
  return HOOKS_ACTIONS.some((action) => action === name);
}

function hooksOf(raw: Raw): Parsed {
  const usage = (message: string): Parsed => ({
    kind: 'usage',
    command: 'hooks',
    message,
  });
  const [, action, extra] = raw.positionals;
  if (raw.values['server'] !== undefined) {
    return usage('Option --server does not apply to hooks.');
  }
  if (action !== undefined && !isHooksAction(action)) {
    return usage(`Unknown hooks action: ${action}.`);
  }
  if (extra !== undefined) return usage(`Unexpected argument: ${extra}.`);
  const shown = shownInstead(raw, 'hooks');
  if (shown !== undefined) return shown;
  if (action === undefined) {
    return usage('Missing hooks action: install or uninstall.');
  }
  return { kind: 'hooks', action };
}

export function parseArguments(argv: string[]): Parsed {
  const raw = read(argv);
  const name = raw.positionals[0];
  const command = name !== undefined && isCommand(name) ? name : undefined;
  const optionMessage = optionError(raw);
  if (optionMessage !== undefined) {
    return { kind: 'usage', command, message: optionMessage };
  }
  if (name !== undefined && command === undefined) {
    return { kind: 'usage', command, message: `Unknown command: ${name}.` };
  }
  if (command === undefined) return withoutCommand(raw);
  if (command === 'hooks') return hooksOf(raw);
  const server = serverOf(command, raw);
  if ('message' in server) return { kind: 'usage', command, ...server };
  const shown = shownInstead(raw, command);
  if (shown !== undefined) return shown;
  if (takesServerUrl(command) && server.origin === undefined) {
    return { kind: 'usage', command, message: 'Missing server URL.' };
  }
  return { kind: 'run', command, origin: server.origin };
}
