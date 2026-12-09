import { describe, expect, it } from 'vitest';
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
const EMAIL = ' bot@example.test ';
const TOKEN = ' atlassian_example_token ';

describe('factorydeck runner start: the Jira variables', () => {
  it('advertises jira with both variables, after the labels of its connected line', async () => {
    t.context.env = {
      ...t.context.env,
      JIRA_EMAIL: EMAIL,
      JIRA_API_TOKEN: TOKEN,
    };
    beats(t, [OK]);
    expect(
      await runIn(t.context, ['runner', 'start', '--label', 'gpu']),
    ).toEqual({
      code: 0,
      stdout: [
        ...connected(
          t.server.origin,
          'Agents: none · Slots: 1 · Labels: gpu · Trackers: jira',
        ),
        'Runner stopped.',
      ],
      stderr: [WARNING],
    });
    expect(heartbeats(t)[0]?.body).toMatchObject({ trackers: ['jira'] });
  });

  it('advertises jira and linear, sorted, with Linear and Jira variables', async () => {
    t.context.env = {
      ...t.context.env,
      LINEAR_API_KEY: 'lin_api_example',
      JIRA_EMAIL: EMAIL,
      JIRA_API_TOKEN: TOKEN,
    };
    beats(t, [OK]);
    expect(await runIn(t.context, ['runner', 'start'])).toEqual({
      code: 0,
      stdout: [
        ...connected(
          t.server.origin,
          'Agents: none · Slots: 1 · Trackers: jira, linear',
        ),
        'Runner stopped.',
      ],
      stderr: [WARNING],
    });
    expect(heartbeats(t)[0]?.body).toMatchObject({
      trackers: ['jira', 'linear'],
    });
  });

  it.each([
    [
      'JIRA_EMAIL alone',
      { JIRA_EMAIL: EMAIL },
      'JIRA_EMAIL is set without JIRA_API_TOKEN: this runner takes no Jira jobs.',
    ],
    [
      'JIRA_API_TOKEN alone',
      { JIRA_API_TOKEN: TOKEN },
      'JIRA_API_TOKEN is set without JIRA_EMAIL: this runner takes no Jira jobs.',
    ],
    [
      'JIRA_EMAIL with a blank token',
      { JIRA_EMAIL: EMAIL, JIRA_API_TOKEN: '   ' },
      'JIRA_EMAIL is set without JIRA_API_TOKEN: this runner takes no Jira jobs.',
    ],
    [
      'JIRA_API_TOKEN with a blank email',
      { JIRA_EMAIL: ' ', JIRA_API_TOKEN: TOKEN },
      'JIRA_API_TOKEN is set without JIRA_EMAIL: this runner takes no Jira jobs.',
    ],
  ])(
    'advertises no jira with %s, and says so once after the warning',
    async (_, variables, line) => {
      t.context.env = { ...t.context.env, ...variables };
      beats(t, [OK, OK]);
      expect(await runIn(t.context, ['runner', 'start'])).toEqual({
        code: 0,
        stdout: [...connected(t.server.origin), 'Runner stopped.'],
        stderr: [WARNING, line],
      });
      const bodies = heartbeats(t).map((beat) => beat.body);
      expect(bodies.length).toBeGreaterThan(2);
      for (const body of bodies) expect(body).toMatchObject({ trackers: [] });
    },
  );

  it('advertises no tracker and says nothing with both variables blank', async () => {
    t.context.env = { ...t.context.env, JIRA_EMAIL: '', JIRA_API_TOKEN: '  ' };
    beats(t, [OK]);
    expect(await runIn(t.context, ['runner', 'start'])).toEqual({
      code: 0,
      stdout: [...connected(t.server.origin), 'Runner stopped.'],
      stderr: [WARNING],
    });
    expect(heartbeats(t)[0]?.body).toMatchObject({ trackers: [] });
  });
});
