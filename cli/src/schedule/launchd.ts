import { mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Context } from '../context.ts';
import { readSettings, writeKeeping } from '../hooks/files.ts';
import {
  INTERVAL_MINUTES,
  ScheduleError,
  type Scheduler,
  failureOf,
  succeed,
} from './scheduler.ts';

export const LAUNCH_LABEL = 'com.factorydeck.push';

const NOT_LOADED = new Set([3, 113]);

export function agentFile(context: Context): string {
  return path.join(
    context.homedir,
    'Library',
    'LaunchAgents',
    `${LAUNCH_LABEL}.plist`,
  );
}

function escaped(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function agentPlist(args: string[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    '  <key>Label</key>',
    `  <string>${LAUNCH_LABEL}</string>`,
    '  <key>ProgramArguments</key>',
    '  <array>',
    ...args.map((arg) => `    <string>${escaped(arg)}</string>`),
    '  </array>',
    '  <key>StartInterval</key>',
    `  <integer>${INTERVAL_MINUTES * 60}</integer>`,
    '</dict>',
    '</plist>',
    '',
  ].join('\n');
}

async function exists(file: string): Promise<boolean> {
  return stat(file).then(
    () => true,
    () => false,
  );
}

function bootstrapArgs(context: Context, file: string): string[] {
  return ['bootstrap', `gui/${context.uid}`, file];
}

function bootout(context: Context) {
  return context.runScheduler('launchctl', [
    'bootout',
    `gui/${context.uid}/${LAUNCH_LABEL}`,
  ]);
}

async function write(file: string, text: string): Promise<void> {
  const made = await mkdir(path.dirname(file), { recursive: true }).then(
    () => true,
    () => false,
  );
  if (!made || !(await writeKeeping(file, text))) {
    throw new ScheduleError(`could not write ${file}`);
  }
}

export const launchd: Scheduler = {
  install: async (context, args) => {
    const file = agentFile(context);
    const previous = await readSettings(file);
    if (previous === undefined) {
      throw new ScheduleError(`could not read ${file}`);
    }
    await write(file, agentPlist(args));
    const before = await bootout(context);
    const wasLoaded = !('failure' in before) && before.code === 0;
    try {
      await succeed(context, 'launchctl', bootstrapArgs(context, file));
    } catch (error) {
      if (previous === '') await rm(file, { force: true });
      else {
        await write(file, previous);
        if (wasLoaded) {
          await context.runScheduler('launchctl', bootstrapArgs(context, file));
        }
      }
      throw error;
    }
  },
  uninstall: async (context) => {
    const file = agentFile(context);
    const present = await exists(file);
    const answer = await bootout(context);
    const unloaded = !('failure' in answer) && answer.code === 0;
    const absent = !('failure' in answer) && NOT_LOADED.has(answer.code);
    if (!present) return unloaded ? 'removed' : 'none';
    if (!unloaded && !absent) {
      throw new ScheduleError(failureOf('launchctl', answer));
    }
    await rm(file, { force: true }).catch(() => {
      throw new ScheduleError(`could not remove ${file}`);
    });
    return 'removed';
  },
  installed: (context) => exists(agentFile(context)),
};
