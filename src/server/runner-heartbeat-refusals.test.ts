import { describe, expect, it } from 'vitest';
import { bearer } from '../test/cli-client.ts';
import {
  BEAT,
  HEARTBEAT_PATH,
  RESTARTED,
  RUN_LOGIN,
  answer,
  heartbeatTest,
} from '../test/runner-heartbeat.ts';

const t = heartbeatTest();

describe('heartbeat refusals', () => {
  const TOO_LONG = 'x'.repeat(65);
  it.each([
    [{ ...BEAT, instance: 'short' }, 'instance'],
    [{ ...BEAT, instance: TOO_LONG }, 'instance'],
    [{ ...BEAT, instance: 'has space in it 0001' }, 'instance'],
    [{ ...BEAT, instance: 1234567890123456 }, 'instance'],
    [{ ...BEAT, start: 'yes' }, 'start'],
    [{ ...BEAT, start: null }, 'start'],
    [{ ...BEAT, version: '   ' }, 'version'],
    [{ ...BEAT, version: 'v'.repeat(41) }, 'version'],
    [{ ...BEAT, version: 'a\u0000b' }, 'version'],
    [{ ...BEAT, version: 2 }, 'version'],
    [{ ...BEAT, agents: undefined }, 'agents'],
    [{ ...BEAT, agents: 'claude-code' }, 'agents'],
    [{ ...BEAT, agents: ['Claude Code'] }, 'agents'],
    [{ ...BEAT, agents: [''] }, 'agents'],
    [{ ...BEAT, agents: ['a'.repeat(41)] }, 'agents'],
    [{ ...BEAT, agents: Array.from({ length: 11 }, () => 'codex') }, 'agents'],
    [{ ...BEAT, labels: null }, 'labels'],
    [{ ...BEAT, labels: ['-gpu'] }, 'labels'],
    [{ ...BEAT, labels: ['g'.repeat(41)] }, 'labels'],
    [{ ...BEAT, labels: ['has space'] }, 'labels'],
    [{ ...BEAT, labels: Array.from({ length: 21 }, () => 'gpu') }, 'labels'],
    [{ ...BEAT, slots: 0 }, 'slots'],
    [{ ...BEAT, slots: 17 }, 'slots'],
    [{ ...BEAT, slots: 1.5 }, 'slots'],
    [{ ...BEAT, slots: '2' }, 'slots'],
    [{ ...BEAT, slots: undefined }, 'slots'],
  ])('refuses %j on %s', async (body, field) => {
    const token = await t.connect(t.cookie);
    const response = await t.beat(token, body);
    expect(response.status).toBe(400);
    expect(((await response.json()) as { field: string }).field).toBe(field);
    expect(await t.runners()).toEqual([]);
  });

  it('names each field with its message, the first failure in order winning', async () => {
    const token = await t.connect(t.cookie);
    const bad = {
      instance: 'short',
      start: 'yes',
      version: '',
      agents: 'x',
      labels: 'x',
      slots: 0,
    };
    const messages = [];
    for (const field of Object.keys(bad)) {
      const response = await t.beat(token, { ...BEAT, ...bad });
      messages.push(await response.json());
      Object.assign(bad, { [field]: BEAT[field as keyof typeof BEAT] });
    }
    expect(messages).toEqual([
      {
        error: 'Instance must be 16 to 64 letters, digits, - or _',
        field: 'instance',
      },
      { error: 'Start must be true or false', field: 'start' },
      { error: 'Version is required', field: 'version' },
      { error: 'Agents must be a list of agent names', field: 'agents' },
      {
        error: 'Labels must be at most 20 names of letters, digits, ., _ or -',
        field: 'labels',
      },
      { error: 'Slots must be a whole number from 1 to 16', field: 'slots' },
    ]);
  });

  it('accepts the edge values: missing start and labels, empty agents, 10 agents, 20 labels, 16 slots', async () => {
    const token = await t.connect(t.cookie);
    const response = await t.beat(token, {
      instance: 'a'.repeat(64),
      version: 'v'.repeat(40),
      agents: Array.from({ length: 10 }, (_, index) => `agent-${index}`),
      labels: Array.from({ length: 20 }, (_, index) => `l${index}`),
      slots: 16,
    });
    expect(response.status).toBe(200);
    const token2 = await t.connect(t.cookie, 'desk');
    const second = await t.beat(token2, {
      instance: '_'.repeat(16),
      version: '1',
      agents: [],
      slots: 1,
    });
    expect(second.status).toBe(200);
  });

  it.each([
    ['null', 'null'],
    ['an array', '[]'],
    ['malformed JSON', '{"instance":'],
    ['an empty body', ''],
  ])(
    'reads %s as an empty object, failing on instance',
    async (_name, body) => {
      const token = await t.connect(t.cookie);
      const response = await t.beat(token, body);
      expect(await answer(response)).toEqual({
        status: 400,
        body: {
          error: 'Instance must be 16 to 64 letters, digits, - or _',
          field: 'instance',
        },
      });
    },
  );
});

describe('the order of the answers', () => {
  const INVALID = { instance: 'short' };

  it('answers 413 to a body over 1 MB before 415 and 401', async () => {
    const response = await t.post(HEARTBEAT_PATH, 'x'.repeat(1024 * 1024 + 1), {
      'content-type': 'text/plain',
    });
    expect(response.status).toBe(413);
  });

  it('answers 415 to a body that is not JSON before 401', async () => {
    const response = await t.post(HEARTBEAT_PATH, 'instance', {
      'content-type': 'text/plain',
    });
    expect(await answer(response)).toEqual({
      status: 415,
      body: { error: 'JSON body expected' },
    });
  });

  it('answers 503 while the database is unreachable before 401 and 400', async () => {
    const response = await t.h.app(false).request(HEARTBEAT_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(INVALID),
    });
    expect(await answer(response)).toEqual({
      status: 503,
      body: { status: 'unreachable', refreshSeconds: 10 },
    });
  });

  it.each([
    ['no token', {}],
    ['a refused token', bearer('fdk_wrong')],
  ])('answers 401 with %s before 400', async (_name, headers) => {
    const response = await t.post(HEARTBEAT_PATH, INVALID, headers);
    expect(await answer(response)).toEqual({ status: 401, body: RUN_LOGIN });
  });

  it('answers 400 before 409', async () => {
    const token = await t.connect(t.cookie);
    await t.beat(token, BEAT);
    const response = await t.beat(token, {
      ...BEAT,
      start: false,
      instance: RESTARTED,
      slots: 0,
    });
    expect(response.status).toBe(400);
  });
});
