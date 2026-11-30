import { existsSync, readFileSync } from 'node:fs';
import type { RunScheduler, SchedulerAnswer } from '../context.ts';

export interface FakeScheduler {
  run: RunScheduler;
  calls: string[][];
  down: string | undefined;
}

function answer(code: number, stdout = '', stderr = ''): SchedulerAnswer {
  return {
    code,
    stdout: Buffer.from(stdout, 'latin1'),
    stderr: Buffer.from(stderr, 'utf8'),
  };
}

type Handler = (args: string[], input: Buffer | undefined) => SchedulerAnswer;

function fake(program: string, handle: Handler): FakeScheduler {
  const scheduler: FakeScheduler = {
    calls: [],
    down: undefined,
    run: (command, args, input) => {
      scheduler.calls.push([command, ...args]);
      if (command !== program) {
        return Promise.reject(new Error(`Unexpected command: ${command}`));
      }
      return Promise.resolve(
        scheduler.down === undefined
          ? handle(args, input)
          : answer(1, '', scheduler.down),
      );
    },
  };
  return scheduler;
}

export interface FakeCrontab extends FakeScheduler {
  table: Buffer | undefined;
}

export function fakeCrontab(initial?: string | Buffer): FakeCrontab {
  const scheduler: FakeCrontab = Object.assign(
    fake('crontab', ([action], input) => {
      if (action === '-l') {
        return scheduler.table === undefined
          ? answer(1, '', 'no crontab for ada\n')
          : answer(0, scheduler.table.toString('latin1'));
      }
      if (action === '-r') scheduler.table = undefined;
      else if (action === '-' && input !== undefined) scheduler.table = input;
      else return answer(1, '', 'usage: crontab file\n');
      return answer(0);
    }),
    {
      table: initial === undefined ? undefined : Buffer.from(initial),
    },
  );
  return scheduler;
}

export interface FakeLaunchd extends FakeScheduler {
  loaded: Map<string, string>;
  refused: string | undefined;
}

function labelOf(plist: string): string {
  return /<key>Label<\/key>\s*<string>([^<]*)<\/string>/.exec(plist)?.[1] ?? '';
}

export function fakeLaunchd(): FakeLaunchd {
  const scheduler: FakeLaunchd = Object.assign(
    fake('launchctl', ([action, target = '', file = '']) => {
      if (action === 'bootout') {
        const label = target.split('/').at(-1) ?? '';
        return scheduler.loaded.delete(label)
          ? answer(0)
          : answer(3, '', 'Boot-out failed: 3: No such process\n');
      }
      if (scheduler.refused !== undefined || !existsSync(file)) {
        return answer(5, '', scheduler.refused ?? 'Bootstrap failed: 5\n');
      }
      const plist = readFileSync(file, 'utf8');
      if (scheduler.loaded.has(labelOf(plist))) {
        return answer(37, '', 'Bootstrap failed: 37: Already loaded\n');
      }
      scheduler.loaded.set(labelOf(plist), plist);
      return answer(0);
    }),
    { loaded: new Map<string, string>(), refused: undefined },
  );
  return scheduler;
}

export interface FakeTasks extends FakeScheduler {
  tasks: Map<string, string[]>;
  definitions: Map<string, Buffer>;
  refused: string | undefined;
}

function createTask(
  scheduler: FakeTasks,
  name: string,
  args: string[],
): SchedulerAnswer {
  if (scheduler.refused !== undefined) {
    return answer(1, '', scheduler.refused);
  }
  if (args.includes('/XML')) {
    const file = args[args.indexOf('/XML') + 1] ?? '';
    if (!existsSync(file)) {
      return answer(1, '', 'ERROR: The system cannot find the file.\n');
    }
    scheduler.definitions.set(name, readFileSync(file));
  }
  scheduler.tasks.set(name, args);
  return answer(0);
}

export function fakeTasks(initial: Record<string, string[]> = {}): FakeTasks {
  const scheduler: FakeTasks = Object.assign(
    fake('schtasks', (args) => {
      const [action] = args;
      const name = args[args.indexOf('/TN') + 1] ?? '';
      const named = args.includes('/TN');
      if (action === '/Create') {
        if (scheduler.tasks.has(name) && !args.includes('/F')) {
          return answer(1, '', 'ERROR: The task already exists.\n');
        }
        return createTask(scheduler, name, args);
      }
      if (action === '/Query' && !named) {
        return answer(0, [...scheduler.tasks.keys()].join('\n'));
      }
      if (!scheduler.tasks.has(name)) {
        return answer(1, '', 'ERREUR : le fichier est introuvable.\n');
      }
      if (action === '/Delete') scheduler.tasks.delete(name);
      return answer(0);
    }),
    {
      tasks: new Map(Object.entries(initial)),
      definitions: new Map<string, Buffer>(),
      refused: undefined,
    },
  );
  return scheduler;
}
