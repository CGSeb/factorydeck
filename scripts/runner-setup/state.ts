import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface SetupState {
  credentialHelpers: string[];
  identity: string[];
  codexLogin: boolean;
  skillsPlugin: string | undefined;
}

export function statePath(home: string): string {
  return path.join(home, '.config', 'factorydeck', 'runner-setup.json');
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function skillsPluginOf(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

export async function readState(home: string): Promise<SetupState> {
  try {
    const parsed: unknown = JSON.parse(await readFile(statePath(home), 'utf8'));
    if (typeof parsed !== 'object' || parsed === null) throw new Error();
    return {
      credentialHelpers: strings(Reflect.get(parsed, 'credentialHelpers')),
      identity: strings(Reflect.get(parsed, 'identity')),
      codexLogin: Reflect.get(parsed, 'codexLogin') === true,
      skillsPlugin: skillsPluginOf(Reflect.get(parsed, 'skillsPlugin')),
    };
  } catch {
    return {
      credentialHelpers: [],
      identity: [],
      codexLogin: false,
      skillsPlugin: undefined,
    };
  }
}

export async function writeState(
  home: string,
  state: SetupState,
): Promise<void> {
  const file = statePath(home);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(state, null, 2)}\n`);
}
