import { appendFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Context, Output } from '../context.ts';
import { writeAtomically } from '../credentials.ts';
import { homeFile } from '../home.ts';

export const LOG_LINES = 1000;

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function stamp(context: Context): string {
  return new Date(context.now()).toISOString();
}

export function pushLogPath(context: Context): string {
  return homeFile(context, 'push.log');
}

export async function appendLine(file: string, line: string): Promise<void> {
  try {
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await appendFile(file, `${line}\n`, { encoding: 'utf8', mode: 0o600 });
  } catch {
    return;
  }
}

export async function trimLog(file: string): Promise<void> {
  const text = await readFile(file, 'utf8').catch(() => '');
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  if (lines.length <= LOG_LINES) return;
  const kept = `${lines.slice(-LOG_LINES).join('\n')}\n`;
  await writeAtomically(file, kept).catch(() => undefined);
}

export interface LogOutput {
  output: Output;
  flushed: () => Promise<void>;
}

export function logOutput(context: Context, file: string): LogOutput {
  let chain = Promise.resolve();
  const writer =
    (prefix: string) =>
    (text: string): void => {
      const time = stamp(context);
      for (const line of text.split(/\r?\n/)) {
        chain = chain.then(() => appendLine(file, `${time} ${prefix}${line}`));
      }
    };
  return {
    output: { out: writer(''), err: writer('error: '), terminal: false },
    flushed: () => chain,
  };
}
