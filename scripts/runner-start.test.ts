import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const script = path.join(import.meta.dirname, 'runner-start.sh');
const setupMain = path.join(import.meta.dirname, 'runner-setup', 'main.ts');

const stubs: Record<string, string> = {
  factorydeck: [
    'echo "factorydeck $* NAME=${FACTORYDECK_RUNNER_NAME-unset} GH=${GH_TOKEN-unset} GHE=${GH_ENTERPRISE_TOKEN-unset}" >> "$FAKE/calls"',
    'if [ "$1" = runner ]; then echo "JIRA_EMAIL=${JIRA_EMAIL-unset} JIRA_API_TOKEN=${JIRA_API_TOKEN-unset}" > "$FAKE/jira"; exit "${FAKE_RUNNER_EXIT:-0}"; fi',
  ].join('\n'),
  gh: 'echo "gh $*" >> "$FAKE/calls"; [ "$1" != api ] || echo \'{"id":1,"login":"octo"}\'',
  git: 'echo "git $*" >> "$FAKE/calls"',
};

let fake: string;

beforeEach(async () => {
  fake = await mkdtemp(path.join(tmpdir(), 'runner-start-'));
  const bin = path.join(fake, 'bin');
  await mkdir(bin);
  await mkdir(path.join(fake, 'home'));
  for (const [name, body] of Object.entries(stubs)) {
    await writeFile(path.join(bin, name), `#!/bin/bash\n${body}\n`, {
      mode: 0o755,
    });
  }
  const copy = (await readFile(script, 'utf8')).replace(
    /^setup=.*$/m,
    `setup=${setupMain}`,
  );
  await writeFile(path.join(fake, 'runner-start'), copy, { mode: 0o755 });
  await writeFile(path.join(fake, 'calls'), '');
});

afterEach(async () => {
  await rm(fake, { recursive: true, force: true });
});

interface Run {
  code: number | null;
  stdout: string;
  stderr: string;
  calls: string[];
}

async function calls(): Promise<string[]> {
  return (await readFile(path.join(fake, 'calls'), 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map((line) => line.replaceAll(fake, '<fake>'));
}

async function start(
  args: string[],
  env: Record<string, string>,
): Promise<Run> {
  const child = spawn(path.join(fake, 'runner-start'), args, {
    env: {
      PATH: [
        path.join(fake, 'bin'),
        path.dirname(process.execPath),
        '/usr/bin',
        '/bin',
      ].join(':'),
      HOME: path.join(fake, 'home'),
      FAKE: fake,
      ...env,
    },
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
  const code = await new Promise<number | null>((resolve) =>
    child.on('close', resolve),
  );
  for (let i = 0; i < 100; i += 1) {
    const found = await calls();
    if (
      code !== 0 ||
      found.some((line) => line.startsWith('factorydeck push'))
    ) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return { code, stdout, stderr, calls: await calls() };
}

const ENV = {
  FACTORYDECK_URL: 'https://deck.example.test',
  FACTORYDECK_RUNNER_TOKEN: 'fdr_example-token',
  FACTORYDECK_RUNNER_NAME: 'box-1',
};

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
      'No git host token: jobs cannot clone or push.',
      'Claude Code: no login, left out.',
      'Codex: no login, left out.',
      'Runner box-1: none · git host none · skills none',
      '',
    ]);
    expect(run.calls.slice(0, 1)).toEqual([
      'factorydeck hooks install NAME=box-1 GH=unset GHE=unset',
    ]);
    expect(run.calls.slice(1).sort()).toEqual([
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
    expect(run.calls.at(-1)).toMatch(/GH=ghp_example GHE=ghp_example$/);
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
