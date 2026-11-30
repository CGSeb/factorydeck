import type { Context } from '../context.ts';
import { shellCommand } from '../hooks/command.ts';
import {
  INTERVAL_MINUTES,
  ScheduleError,
  type Scheduler,
  failureOf,
  succeed,
} from './scheduler.ts';

export const TASK_NAME = 'FactoryDeck push';

async function taskExists(context: Context): Promise<boolean> {
  const answer = await context.runScheduler('schtasks', [
    '/Query',
    '/TN',
    TASK_NAME,
  ]);
  if ('failure' in answer) {
    throw new ScheduleError(failureOf('schtasks', answer));
  }
  if (answer.code === 0) return true;
  await succeed(context, 'schtasks', ['/Query', '/FO', 'CSV', '/NH']);
  return false;
}

export const taskScheduler: Scheduler = {
  install: async (context, args) => {
    await succeed(context, 'schtasks', [
      '/Create',
      '/TN',
      TASK_NAME,
      '/SC',
      'MINUTE',
      '/MO',
      String(INTERVAL_MINUTES),
      '/TR',
      shellCommand(args),
      '/F',
    ]);
  },
  uninstall: async (context) => {
    if (!(await taskExists(context))) return 'none';
    await succeed(context, 'schtasks', ['/Delete', '/TN', TASK_NAME, '/F']);
    return 'removed';
  },
  installed: taskExists,
};
