import type { Context, SchedulerAnswer } from '../context.ts';

export const INTERVAL_MINUTES = 10;

export class ScheduleError extends Error {}

export type Removal = 'removed' | 'none';

export interface Scheduler {
  install: (context: Context, args: string[]) => Promise<void>;
  uninstall: (context: Context) => Promise<Removal>;
  installed: (context: Context) => Promise<boolean>;
}

export function failureOf(command: string, answer: SchedulerAnswer): string {
  if ('failure' in answer) return answer.failure;
  const line = answer.stderr
    .toString('utf8')
    .split('\n')
    .map((item) => item.trim())
    .find((item) => item !== '');
  return line ?? `${command} exited with code ${answer.code}`;
}

export async function succeed(
  context: Context,
  command: string,
  args: string[],
  input?: Buffer,
): Promise<Buffer> {
  const answer = await context.runScheduler(command, args, input);
  if ('failure' in answer || answer.code !== 0) {
    throw new ScheduleError(failureOf(command, answer));
  }
  return answer.stdout;
}
