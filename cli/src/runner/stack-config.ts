import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'yaml';
import { firstLine } from './texts.ts';

export const FACTORY_FILE = 'docs/agents/factory.yml';
export const STACK_FAILURE = 'Could not start the test stack';
const VARIABLE = /^[A-Z_][A-Z0-9_]*$/;

export interface StackConfig {
  file: string;
  env: [string, string][];
}

export type StackRead =
  | { status: 'none' }
  | { status: 'stack'; stack: StackConfig }
  | { status: 'failed'; failure: string };

type Fields = Record<string, unknown>;

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function configError(line: string): StackRead {
  return {
    status: 'failed',
    failure: `${STACK_FAILURE}: ${FACTORY_FILE}: ${line}`,
  };
}

function notAFile(file: string): StackRead {
  return {
    status: 'failed',
    failure: `${STACK_FAILURE}: ${file} is not a file of the repository`,
  };
}

async function factoryText(repo: string): Promise<string | undefined> {
  try {
    return await readFile(path.join(repo, FACTORY_FILE), 'utf8');
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : '';
    if (code === 'ENOENT' || code === 'ENOTDIR') return undefined;
    throw error;
  }
}

function servicesOf(value: unknown): Fields | undefined {
  if (!isFields(value)) return undefined;
  const { checks } = value;
  if (!isFields(checks)) return undefined;
  const { services } = checks;
  return isFields(services) ? services : undefined;
}

function envOf(value: unknown): [string, string][] | string {
  if (!isFields(value)) return 'checks.services.stack_env is not a map';
  const env: [string, string][] = [];
  for (const [name, template] of Object.entries(value)) {
    if (!VARIABLE.test(name)) {
      return `checks.services.stack_env: ${name} is not a variable name`;
    }
    if (typeof template !== 'string') {
      return `checks.services.stack_env.${name} is not a string`;
    }
    env.push([name, template]);
  }
  return env;
}

function inside(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return (
    relative !== '' &&
    !relative.startsWith(`..${path.sep}`) &&
    relative !== '..' &&
    !path.isAbsolute(relative)
  );
}

async function isRepositoryFile(repo: string, file: string): Promise<boolean> {
  if (file === '' || path.isAbsolute(file) || file.startsWith('~')) {
    return false;
  }
  const resolved = path.resolve(repo, file);
  if (!inside(repo, resolved)) return false;
  try {
    const [root, real] = await Promise.all([
      realpath(repo),
      realpath(resolved),
    ]);
    return inside(root, real) && (await stat(real)).isFile();
  } catch {
    return false;
  }
}

async function readConfig(repo: string): Promise<StackRead> {
  const text = await factoryText(repo);
  if (text === undefined) return { status: 'none' };
  let value: unknown;
  try {
    value = parse(text, { logLevel: 'error' }) as unknown;
  } catch (error) {
    return configError(firstLine(messageOf(error)));
  }
  const services = servicesOf(value);
  if (services === undefined || !('stack' in services)) {
    return { status: 'none' };
  }
  const file = services['stack'];
  if (typeof file !== 'string') {
    return configError('checks.services.stack is not a string');
  }
  if (file === 'none') return { status: 'none' };
  const env = 'stack_env' in services ? envOf(services['stack_env']) : [];
  if (typeof env === 'string') return configError(env);
  if (!(await isRepositoryFile(repo, file))) return notAFile(file);
  return { status: 'stack', stack: { file, env } };
}

export async function readStackConfig(repo: string): Promise<StackRead> {
  try {
    return await readConfig(repo);
  } catch (error) {
    return configError(firstLine(messageOf(error)));
  }
}
