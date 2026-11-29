import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach } from 'vitest';
import {
  type FakeContext,
  fakeContext,
  removeContext,
} from './fake-context.ts';

export class Hooked {
  #context: FakeContext | undefined;
  claudeDir = '';
  codexDir = '';

  get context(): FakeContext {
    if (this.#context === undefined) throw new Error('No context yet');
    return this.#context;
  }

  async start(): Promise<void> {
    this.#context = await fakeContext();
    this.claudeDir = path.join(this.#context.homedir, '.claude');
    this.codexDir = path.join(this.#context.homedir, '.codex');
  }
}

export function useHooked(): Hooked {
  const hooked = new Hooked();
  beforeEach(() => hooked.start());
  afterEach(() => removeContext(hooked.context));
  return hooked;
}

export function claudeFile(h: Hooked): string {
  return path.join(h.claudeDir, 'settings.json');
}

export function codexFile(h: Hooked): string {
  return path.join(h.codexDir, 'config.toml');
}

export function command(h: Hooked): string {
  return `"${h.context.nodePath}" "${h.context.entryFile}" push --hook`;
}

export function args(h: Hooked): string[] {
  return [h.context.nodePath, h.context.entryFile, 'push', '--hook'];
}

export function notifyLine(h: Hooked): string {
  return `notify = ['${h.context.nodePath}', '${h.context.entryFile}', 'push', '--hook']`;
}

export function ourGroup(h: Hooked, commandLine = command(h)): object {
  return { hooks: [{ type: 'command', command: commandLine }] };
}

export async function readJson(file: string): Promise<unknown> {
  return JSON.parse(await readFile(file, 'utf8')) as unknown;
}

export async function agents(h: Hooked): Promise<void> {
  await mkdir(h.claudeDir, { recursive: true });
  await mkdir(h.codexDir, { recursive: true });
}
