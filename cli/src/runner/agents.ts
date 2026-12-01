import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import path from 'node:path';

interface Adapter {
  agent: string;
  program: string;
}

const ADAPTERS: Adapter[] = [{ agent: 'claude-code', program: 'claude' }];

async function isExecutableFile(file: string): Promise<boolean> {
  try {
    if (!(await stat(file)).isFile()) return false;
    await access(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function onPath(
  program: string,
  pathValue: string | undefined,
  cwd: string,
): Promise<boolean> {
  const folders = (pathValue ?? '')
    .split(path.delimiter)
    .filter((folder) => folder !== '');
  for (const folder of folders) {
    if (await isExecutableFile(path.resolve(cwd, folder, program))) {
      return true;
    }
  }
  return false;
}

export async function findAgents(
  pathValue: string | undefined,
  cwd: string,
): Promise<string[]> {
  const found: string[] = [];
  for (const { agent, program } of ADAPTERS) {
    if (await onPath(program, pathValue, cwd)) found.push(agent);
  }
  return found;
}
