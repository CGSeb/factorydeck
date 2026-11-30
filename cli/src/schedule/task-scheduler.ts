import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Context } from '../context.ts';
import { shellCommand } from '../hooks/command.ts';
import { cliHome } from '../home.ts';
import { escapedXml } from './xml.ts';
import {
  INTERVAL_MINUTES,
  ScheduleError,
  type Scheduler,
  failureOf,
  succeed,
} from './scheduler.ts';

export const TASK_NAME = 'FactoryDeck push';

const TASK_FILE = 'schedule-task.xml';
const CONSOLE_HOST = '%SystemRoot%\\System32\\conhost.exe';
const PAST_START = '2026-01-01T00:00:00';

function taskDefinition(args: string[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-16"?>',
    '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">',
    '  <Triggers>',
    '    <TimeTrigger>',
    '      <Repetition>',
    `        <Interval>PT${INTERVAL_MINUTES}M</Interval>`,
    '      </Repetition>',
    `      <StartBoundary>${PAST_START}</StartBoundary>`,
    '    </TimeTrigger>',
    '  </Triggers>',
    '  <Principals>',
    '    <Principal id="Author">',
    '      <LogonType>InteractiveToken</LogonType>',
    '      <RunLevel>LeastPrivilege</RunLevel>',
    '    </Principal>',
    '  </Principals>',
    '  <Settings>',
    '    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>',
    '    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>',
    '  </Settings>',
    '  <Actions Context="Author">',
    '    <Exec>',
    `      <Command>${CONSOLE_HOST}</Command>`,
    `      <Arguments>${escapedXml(`--headless ${shellCommand(args)}`)}</Arguments>`,
    '    </Exec>',
    '  </Actions>',
    '</Task>',
    '',
  ].join('\r\n');
}

function taskFile(context: Context): string {
  return path.join(cliHome(context), TASK_FILE);
}

async function writeDefinition(file: string, text: string): Promise<void> {
  try {
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await writeFile(file, Buffer.from(`\uFEFF${text}`, 'utf16le'));
  } catch {
    throw new ScheduleError(`could not write ${file}`);
  }
}

function removeDefinition(file: string): Promise<void> {
  return rm(file, { force: true }).catch(() => undefined);
}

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
    const file = taskFile(context);
    await writeDefinition(file, taskDefinition(args));
    try {
      await succeed(context, 'schtasks', [
        '/Create',
        '/TN',
        TASK_NAME,
        '/XML',
        file,
        '/F',
      ]);
    } finally {
      await removeDefinition(file);
    }
  },
  uninstall: async (context) => {
    await removeDefinition(taskFile(context));
    if (!(await taskExists(context))) return 'none';
    await succeed(context, 'schtasks', ['/Delete', '/TN', TASK_NAME, '/F']);
    return 'removed';
  },
  installed: taskExists,
};
