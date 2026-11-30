import type { Context } from '../context.ts';
import {
  INTERVAL_MINUTES,
  ScheduleError,
  type Scheduler,
  failureOf,
  succeed,
} from './scheduler.ts';

export const CRON_MARKER = '# factorydeck-schedule';

const NO_CRONTAB = /no crontab for/i;

function quoted(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`.replaceAll('%', '\\%');
}

export function cronLine(args: string[]): string {
  const [node = '', entry = '', ...rest] = args;
  const command = [quoted(node), quoted(entry), ...rest].join(' ');
  return `*/${INTERVAL_MINUTES} * * * * ${command} ${CRON_MARKER}`;
}

function isOurs(line: string): boolean {
  return line.trimEnd().endsWith(CRON_MARKER);
}

async function readLines(context: Context): Promise<string[]> {
  const answer = await context.runScheduler('crontab', ['-l']);
  if ('failure' in answer || answer.code !== 0) {
    const reason = failureOf('crontab', answer);
    if (!('failure' in answer) && NO_CRONTAB.test(reason)) return [];
    throw new ScheduleError(reason);
  }
  const lines = answer.stdout.toString('latin1').split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

async function writeLines(context: Context, lines: string[]): Promise<void> {
  if (lines.length === 0) {
    await succeed(context, 'crontab', ['-r']);
    return;
  }
  const text = lines.map((line) => `${line}\n`).join('');
  await succeed(context, 'crontab', ['-'], Buffer.from(text, 'latin1'));
}

export const cron: Scheduler = {
  install: async (context, args) => {
    const others = (await readLines(context)).filter((line) => !isOurs(line));
    const ours = Buffer.from(cronLine(args), 'utf8').toString('latin1');
    await writeLines(context, [...others, ours]);
  },
  uninstall: async (context) => {
    const lines = await readLines(context);
    const others = lines.filter((line) => !isOurs(line));
    if (others.length === lines.length) return 'none';
    await writeLines(context, others);
    return 'removed';
  },
  installed: async (context) =>
    (await readLines(context)).some(
      (line) => isOurs(line) && !line.trimStart().startsWith('#'),
    ),
};
