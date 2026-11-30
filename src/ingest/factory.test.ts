import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  assistant,
  sessionsFolder,
  title,
  writeLog,
} from '../test/session-logs.ts';
import { sessionCwd } from './factory.ts';

let folder: string;

beforeEach(async () => {
  folder = await sessionsFolder();
});

async function log(name: string, at: number, cwd?: string): Promise<string> {
  const path = join(folder, `${name}.jsonl`);
  await writeLog(path, [
    assistant(
      { uuid: name, at, ...(cwd === undefined ? {} : { cwd }) },
      { requestId: name },
    ),
  ]);
  return path;
}

async function mainWithoutCwd(): Promise<string> {
  const path = join(folder, 'main.jsonl');
  await writeLog(path, [title('No working directory')]);
  return path;
}

describe('the working directory of a session', () => {
  it('is the one of the main log, whatever its sub-agents hold', async () => {
    const main = await log('main', 5, '/work/main');
    const subAgents = [{ id: 'a', path: await log('a', 1, '/work/a') }];
    expect(await sessionCwd({ main, subAgents })).toBe('/work/main');
  });

  it('is, without one in the main log, that of the sub-agent that started first', async () => {
    const subAgents = [
      { id: 'a', path: await log('a', 3, '/work/later') },
      { id: 'b', path: await log('b', 2, '/work/earlier') },
      { id: 'c', path: await log('c', 1) },
    ];
    expect(await sessionCwd({ main: await mainWithoutCwd(), subAgents })).toBe(
      '/work/earlier',
    );
  });

  it('is that of the smallest agent id when two sub-agents started together', async () => {
    const subAgents = [
      { id: 'b', path: await log('b', 2, '/work/b') },
      { id: 'a', path: await log('a', 2, '/work/a') },
    ];
    expect(await sessionCwd({ main: await mainWithoutCwd(), subAgents })).toBe(
      '/work/a',
    );
  });

  it('is none when no log holds one', async () => {
    const subAgents = [{ id: 'a', path: await log('a', 1) }];
    expect(
      await sessionCwd({ main: await mainWithoutCwd(), subAgents }),
    ).toBeNull();
  });
});
