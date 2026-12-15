import { compareText } from '../../../src/text/compare.ts';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { instanceFolder } from './workspace.ts';

export const STACK_NAME = /^fd-run-([0-9]+)$/;

/**
 * The folder where a runner notes each test stack it starts, so that at its
 * next start it only removes its own: other runners may share the Docker daemon.
 */
export function stackRecords(home: string, origin: string): string {
  return path.join(home, 'runner', instanceFolder(origin), '.stacks');
}

export async function recordStack(folder: string, name: string): Promise<void> {
  try {
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, name), '');
  } catch {
    return;
  }
}

export async function forgetStack(folder: string, name: string): Promise<void> {
  await rm(path.join(folder, name), { force: true }).catch(() => undefined);
}

export async function recordedStacks(folder: string): Promise<string[]> {
  try {
    const names = await readdir(folder);
    return names.filter((name) => STACK_NAME.test(name)).sort(compareText);
  } catch {
    return [];
  }
}
