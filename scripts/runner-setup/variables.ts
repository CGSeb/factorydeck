import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { type Env, value } from './context.ts';

export const URL_VARIABLE = 'FACTORYDECK_URL';
export const TOKEN_VARIABLE = 'FACTORYDECK_RUNNER_TOKEN';
export const NAME_VARIABLE = 'FACTORYDECK_RUNNER_NAME';
export const SLOTS_VARIABLE = 'FACTORYDECK_RUNNER_SLOTS';
export const LABELS_VARIABLE = 'FACTORYDECK_RUNNER_LABELS';
export const MAX_SLOTS = 16;
export const MAX_LABELS = 20;
export const MAX_NAME = 64;
export const SLOTS_INVALID = `${SLOTS_VARIABLE} must be a whole number from 1 to ${String(MAX_SLOTS)}`;
export const NAME_INVALID = `${NAME_VARIABLE} must be 1 to 64 characters from A-Z a-z 0-9 . _ -.`;
export const LABEL_INVALID =
  '--label must start with a letter or digit, then letters, digits, ., _ or -, at most 40';
export const LABELS_TOO_MANY = `--label can be given at most ${String(MAX_LABELS)} times`;
const LABEL = /^[a-z0-9][a-z0-9._-]{0,39}$/;
const DIGITS = /^\d+$/;
const NAME = /^[A-Za-z0-9._-]{1,64}$/;
const OUTSIDE_NAME = /[^A-Za-z0-9._-]/;
const HTTP_SCHEME = /^https?:\/\//i;

export function missingLine(name: string): string {
  return `Set ${name} in the runner's .env.`;
}

export function serverOrigin(input: string): string | undefined {
  const trimmed = input.trim();
  if (!HTTP_SCHEME.test(trimmed) || !URL.canParse(trimmed)) return undefined;
  const url = new URL(trimmed);
  if (url.username !== '' || url.password !== '') return undefined;
  return url.origin;
}

export function cleanName(source: string): string {
  return Array.from(source.trim())
    .map((character) => (OUTSIDE_NAME.test(character) ? '-' : character))
    .slice(0, MAX_NAME)
    .join('');
}

function optionGiven(args: string[], option: string): boolean {
  return args.some((arg) => arg === option || arg.startsWith(`${option}=`));
}

function urlArgument(args: string[]): string | undefined {
  const many = { type: 'string', multiple: true } as const;
  const { values, positionals } = parseArgs({
    args,
    options: {
      server: { type: 'string' },
      slots: many,
      label: many,
      agent: many,
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
    allowPositionals: true,
    strict: false,
  });
  return typeof values.server === 'string' ? values.server : positionals[0];
}

function cliHome(env: Env, home: string): string {
  const given = value(env, 'FACTORYDECK_CLI_HOME');
  if (given === undefined) return path.join(home, '.config', 'factorydeck');
  if (given === '~') return home;
  if (given.startsWith('~/')) return path.join(home, given.slice(2));
  return path.resolve(home, given);
}

async function storedMachine(
  origin: string,
  env: Env,
  home: string,
): Promise<string | undefined> {
  try {
    const file = path.join(cliHome(env, home), 'credentials.json');
    const parsed: unknown = JSON.parse(await readFile(file, 'utf8'));
    const servers: unknown =
      typeof parsed === 'object' && parsed !== null
        ? Reflect.get(parsed, 'servers')
        : undefined;
    if (typeof servers !== 'object' || servers === null) return undefined;
    if (!Object.hasOwn(servers, origin)) return undefined;
    const entry: unknown = Reflect.get(servers, origin);
    const machine: unknown =
      typeof entry === 'object' && entry !== null
        ? Reflect.get(entry, 'machine')
        : undefined;
    return typeof machine === 'string' ? machine : '';
  } catch {
    return undefined;
  }
}

interface Route {
  missing: string[];
  storedMachine?: string;
}

async function routeOf(args: string[], env: Env, home: string): Promise<Route> {
  const fromArgs = urlArgument(args);
  const fromEnv = value(env, URL_VARIABLE);
  const url = fromArgs ?? fromEnv;
  const hasToken = value(env, TOKEN_VARIABLE) !== undefined;
  if (url === undefined) {
    return {
      missing: hasToken ? [URL_VARIABLE] : [URL_VARIABLE, TOKEN_VARIABLE],
    };
  }
  const origin = serverOrigin(url);
  if (origin === undefined) return { missing: [] };
  const envOrigin = fromEnv === undefined ? undefined : serverOrigin(fromEnv);
  if (hasToken && envOrigin === origin) return { missing: [] };
  const machine = await storedMachine(origin, env, home);
  if (machine !== undefined) return { missing: [], storedMachine: machine };
  if (!hasToken) return { missing: [TOKEN_VARIABLE] };
  return { missing: fromEnv === undefined ? [URL_VARIABLE] : [] };
}

async function hostName(file: string): Promise<string> {
  try {
    return cleanName(await readFile(file, 'utf8'));
  } catch {
    return '';
  }
}

async function runnerName(
  env: Env,
  hostHostnameFile: string,
  hostname: string,
): Promise<string | { message: string }> {
  const given = value(env, NAME_VARIABLE);
  if (given !== undefined) {
    return NAME.test(given) ? given : { message: NAME_INVALID };
  }
  const fromHost = await hostName(hostHostnameFile);
  return fromHost === '' ? cleanName(hostname) : fromHost;
}

function slotsArgs(env: Env): string[] | { message: string } {
  const given = value(env, SLOTS_VARIABLE);
  if (given === undefined) return [];
  if (!DIGITS.test(given)) return { message: SLOTS_INVALID };
  const slots = Number(given);
  if (slots < 1 || slots > MAX_SLOTS) return { message: SLOTS_INVALID };
  return ['--slots', String(slots)];
}

function labelsArgs(env: Env): string[] | { message: string } {
  const given = value(env, LABELS_VARIABLE);
  if (given === undefined) return [];
  const labels = new Set<string>();
  for (const item of given.split(',')) {
    const label = item.trim().toLowerCase();
    if (label === '') continue;
    if (!LABEL.test(label)) return { message: LABEL_INVALID };
    labels.add(label);
  }
  if (labels.size > MAX_LABELS) return { message: LABELS_TOO_MANY };
  return [...labels].flatMap((label) => ['--label', label]);
}

export interface Start {
  name: string;
  args: string[];
}

export async function readStart(
  args: string[],
  env: Env,
  places: { home: string; hostHostnameFile: string; hostname: string },
): Promise<Start | { lines: string[] }> {
  const route = await routeOf(args, env, places.home);
  if (route.missing.length > 0)
    return { lines: route.missing.map(missingLine) };
  const name = await runnerName(env, places.hostHostnameFile, places.hostname);
  if (typeof name !== 'string') return { lines: [name.message] };
  const chosen =
    route.storedMachine === undefined || route.storedMachine === ''
      ? name
      : route.storedMachine;
  const slots = optionGiven(args, '--slots') ? [] : slotsArgs(env);
  if ('message' in slots) return { lines: [slots.message] };
  const labels = optionGiven(args, '--label') ? [] : labelsArgs(env);
  if ('message' in labels) return { lines: [labels.message] };
  return { name: chosen, args: [...args, ...slots, ...labels] };
}
