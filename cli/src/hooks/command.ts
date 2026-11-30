import { existsSync } from 'node:fs';
import type { Context } from '../context.ts';

export const HOOK_TAIL = ['push', '--hook'] as const;

export function hookArgs(context: Context): string[] {
  return [context.nodePath, context.entryFile, ...HOOK_TAIL];
}

export function shellCommand(args: string[]): string {
  const [node = '', entry = '', ...rest] = args;
  return [`"${node}"`, `"${entry}"`, ...rest].join(' ');
}

export function isOurCommand(command: string): boolean {
  const trimmed = command.trim();
  return (
    trimmed.endsWith(HOOK_TAIL.join(' ')) && trimmed.includes('factorydeck')
  );
}

export function missingPath(paths: string[]): string | undefined {
  return paths.find((file) => !existsSync(file));
}

export function quotedPaths(command: string): string[] {
  return Array.from(command.matchAll(/"([^"]*)"/g), (match) => match[1] ?? '');
}
