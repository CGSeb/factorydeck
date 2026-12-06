import { chmod, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseArguments } from './arguments.ts';
import { runIn } from './test/fake-context.ts';
import {
  OK,
  WARNING,
  beats,
  connected,
  heartbeats,
  runnerTest,
} from './test/runner-fixtures.ts';

const t = runnerTest();

const AGENT_INVALID = '--agent must be claude-code, codex, opencode or none';

async function claudeOnPath(): Promise<void> {
  const bin = path.join(t.context.home, 'bin');
  await mkdir(bin, { recursive: true });
  await writeFile(path.join(bin, 'claude'), '#!/bin/sh\n');
  await chmod(path.join(bin, 'claude'), 0o755);
  t.context.env = { ...t.context.env, PATH: bin };
}

function sentAgents(): unknown {
  return Reflect.get(heartbeats(t)[0]?.body ?? {}, 'agents');
}

describe('factorydeck runner start --agent', () => {
  it.each([
    [['--agent', 'codex'], ['codex']],
    [
      ['--agent', ' Codex ', '--agent=claude-code'],
      ['claude-code', 'codex'],
    ],
    [['--agent', 'codex', '--agent', 'codex'], ['codex']],
    [['--agent', 'none'], []],
    [['--agent', 'none', '--agent', 'none'], []],
    [[], undefined],
  ])('reads %j as the agents %j', (options, agents) => {
    expect(parseArguments(['runner', 'start', ...options])).toMatchObject({
      kind: 'runner',
      agents,
    });
  });

  it.each([
    [['--agent', 'gemini'], AGENT_INVALID],
    [['--agent', ''], AGENT_INVALID],
    [['--agent'], AGENT_INVALID],
    [
      ['--agent', 'none', '--agent', 'codex'],
      '--agent none cannot be given with another agent',
    ],
  ])('refuses %j with a usage error', async (options, message) => {
    const result = await runIn(t.context, ['runner', 'start', ...options]);
    expect(result.code).toBe(2);
    expect(result.stderr[0]).toBe(message);
    expect(heartbeats(t)).toEqual([]);
  });

  it('offers only the given agents, even one not on the PATH', async () => {
    await claudeOnPath();
    beats(t, [OK]);
    const result = await runIn(t.context, [
      'runner',
      'start',
      '--agent',
      'codex',
    ]);
    expect(result).toEqual({
      code: 0,
      stdout: [
        ...connected(t.server.origin, 'Agents: codex · Slots: 1'),
        'Runner stopped.',
      ],
      stderr: [WARNING],
    });
    expect(sentAgents()).toEqual(['codex']);
  });

  it('connects with no agent and takes no job with --agent none', async () => {
    await claudeOnPath();
    beats(t, [OK]);
    const result = await runIn(t.context, [
      'runner',
      'start',
      '--agent',
      'none',
    ]);
    expect(result.stdout).toEqual([
      ...connected(t.server.origin),
      'Runner stopped.',
    ]);
    expect(sentAgents()).toEqual([]);
    expect(
      t.server.received.filter((received) => received.path.endsWith('/claim')),
    ).toEqual([]);
  });

  it('finds the agents on the PATH without --agent, as before', async () => {
    await claudeOnPath();
    beats(t, [OK]);
    await runIn(t.context, ['runner', 'start']);
    expect(sentAgents()).toEqual(['claude-code']);
  });
});
