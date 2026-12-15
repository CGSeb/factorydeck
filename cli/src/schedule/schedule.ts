import { withoutTrailing } from '../../../src/text/trailing.ts';
import type { Context } from '../context.ts';
import { hookArgs } from '../hooks/command.ts';
import { underWsl } from '../push/logs.ts';
import { cron } from './cron.ts';
import { launchd } from './launchd.ts';
import {
  INTERVAL_MINUTES,
  ScheduleError,
  type Scheduler,
} from './scheduler.ts';
import { taskScheduler } from './task-scheduler.ts';

export const SCHEDULE_ACTIONS = ['install', 'uninstall'] as const;

export type ScheduleAction = (typeof SCHEDULE_ACTIONS)[number];

function schedulerOf({ platform }: Context): Scheduler {
  if (platform === 'darwin') return launchd;
  return platform === 'win32' ? taskScheduler : cron;
}

async function install(context: Context): Promise<void> {
  await schedulerOf(context).install(context, hookArgs(context));
  context.output.out(`Scheduled every ${INTERVAL_MINUTES} minutes.`);
  if (underWsl(context)) {
    context.output.out('WSL runs cron only while a WSL session is open.');
  }
}

async function uninstall(context: Context): Promise<void> {
  const removal = await schedulerOf(context).uninstall(context);
  context.output.out(
    removal === 'removed' ? 'Schedule removed.' : 'No schedule installed.',
  );
}

export async function schedule(
  action: ScheduleAction,
  context: Context,
): Promise<number> {
  if (action === 'install' && context.entryFile.includes('_npx')) {
    context.output.err('Install globally first: npm i -g factorydeck');
    return 1;
  }
  try {
    await (action === 'install' ? install(context) : uninstall(context));
    return 0;
  } catch (error) {
    if (!(error instanceof ScheduleError)) throw error;
    const verb = action === 'install' ? 'install' : 'remove';
    const reason = withoutTrailing(error.message, '.');
    context.output.err(`Could not ${verb} the schedule: ${reason}.`);
    return 1;
  }
}

export async function scheduleLine(context: Context): Promise<string> {
  const installed = await schedulerOf(context)
    .installed(context)
    .catch(() => false);
  return `Schedule: ${installed ? `every ${INTERVAL_MINUTES} minutes` : 'none'}`;
}
