import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ENV, fake, start, startTest } from './runner-start-harness.ts';

startTest();

describe('the runner start script', () => {
  it('runs the setup, starts one push in the background, then the runner with the setup arguments', async () => {
    const run = await start([], {
      ...ENV,
      FACTORYDECK_RUNNER_SLOTS: ' 2 ',
      GH_TOKEN: '   ',
    });
    expect(run.code).toBe(0);
    expect(run.stderr).toBe('');
    expect(run.stdout.split('\n')).toEqual([
      'Claude Code CLI unchanged at 2.1.0.',
      'Codex CLI unchanged at 0.100.0.',
      'No git host token: jobs cannot clone or push.',
      'Claude Code: no login, left out.',
      'Codex: no login, left out.',
      'Runner box-1: none · git host none · skills none',
      '',
    ]);
    const own = run.calls.filter((call) => call.startsWith('factorydeck'));
    expect(own.slice(0, 1)).toEqual([
      'factorydeck hooks install NAME=box-1 GH=unset GHE=unset',
    ]);
    expect(own.slice(1).sort()).toEqual([
      'factorydeck push NAME=box-1 GH=unset GHE=unset',
      'factorydeck runner start --slots 2 --agent none NAME=box-1 GH=unset GHE=unset',
    ]);
  });

  it('passes a URL argument to the runner only, and exits with the runner code', async () => {
    const run = await start(['https://arg.example.test'], {
      ...ENV,
      FAKE_RUNNER_EXIT: '3',
    });
    expect(run.code).toBe(3);
    expect(run.calls).toContain(
      'factorydeck push NAME=box-1 GH=unset GHE=unset',
    );
    expect(run.calls).toEqual(
      expect.arrayContaining([
        expect.stringMatching(
          /^factorydeck runner start https:\/\/arg\.example\.test /,
        ),
      ]),
    );
  });

  it('stops before the setup, with exit code 2, on a missing variable', async () => {
    const run = await start([], { FACTORYDECK_RUNNER_NAME: 'box-1' });
    expect(run.code).toBe(2);
    expect(run.stderr).toBe(
      "Set FACTORYDECK_URL in the runner's .env.\nSet FACTORYDECK_RUNNER_TOKEN in the runner's .env.\n",
    );
    expect(run.calls).toEqual([]);
  });

  it('passes a trimmed GH_TOKEN, and as GH_ENTERPRISE_TOKEN for another GitHub host', async () => {
    const run = await start([], {
      ...ENV,
      GH_TOKEN: ' ghp_example ',
      GH_HOST: 'ghe.example.test',
    });
    expect(run.calls).toContain(
      'gh auth setup-git --hostname ghe.example.test',
    );
    expect(
      run.calls.filter((call) => call.startsWith('factorydeck')).at(-1),
    ).toMatch(/GH=ghp_example GHE=ghp_example$/);
  });

  it('prints no secret value', async () => {
    const run = await start([], {
      ...ENV,
      GH_TOKEN: 'ghp_example_value',
      ANTHROPIC_API_KEY: 'sk-ant-example-value',
      LINEAR_API_KEY: 'lin_api_example_value',
      JIRA_API_TOKEN: 'atlassian_example_value',
    });
    expect(run.stdout + run.stderr).not.toMatch(
      /ghp_example_value|sk-ant-example-value|fdr_example-token|lin_api_example_value|atlassian_example_value/,
    );
  });

  it.each([
    [
      'trims',
      { JIRA_EMAIL: ' bot@example.test ', JIRA_API_TOKEN: '\tatlassian_x ' },
      'JIRA_EMAIL=bot@example.test JIRA_API_TOKEN=atlassian_x',
    ],
    [
      'unsets when blank',
      { JIRA_EMAIL: '   ', JIRA_API_TOKEN: '' },
      'JIRA_EMAIL=unset JIRA_API_TOKEN=unset',
    ],
  ])(
    '%s the Jira variables before the runner reads them',
    async (_, jira, seen) => {
      const run = await start([], { ...ENV, ...jira });
      expect(run.code).toBe(0);
      expect((await readFile(path.join(fake, 'jira'), 'utf8')).trim()).toBe(
        seen,
      );
    },
  );
});
