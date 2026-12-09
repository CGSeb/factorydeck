import { execFile } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  JOB_VARIABLES,
  clearJobEnvironment,
} from '../src/test/job-environment.ts';

const root = path.resolve(import.meta.dirname, '..');

async function text(file: string): Promise<string> {
  return readFile(path.join(root, file), 'utf8');
}

interface Variable {
  name: string;
  value: string;
  commented: boolean;
  comment: string;
}

const VARIABLE = /^(# )?([A-Z][A-Z0-9_]*)=(.*)$/;
const GROUP = /^## (.+)$/;

async function example(): Promise<Map<string, Variable[]>> {
  const lines = (await text('deploy/runner/.env.example')).split('\n');
  const groups = new Map<string, Variable[]>();
  let group: Variable[] = [];
  lines.forEach((line, index) => {
    const title = GROUP.exec(line)?.[1];
    if (title !== undefined) {
      group = [];
      groups.set(title, group);
    }
    const found = VARIABLE.exec(line);
    if (found === null) return;
    group.push({
      name: found[2] ?? '',
      value: found[3] ?? '',
      commented: found[1] !== undefined,
      comment: lines[index - 1] ?? '',
    });
  });
  return groups;
}

async function variables(): Promise<Variable[]> {
  return [...(await example()).values()].flat();
}

async function exampleNames(): Promise<string[]> {
  return (await variables()).map(({ name }) => name).toSorted();
}

async function tableNames(file: string, heading: string): Promise<string[]> {
  const content = await text(file);
  const start = content.indexOf(`\n${heading}\n`);
  expect(start).toBeGreaterThan(-1);
  const lines = content.slice(start + heading.length + 2).split('\n');
  const first = lines.findIndex((line) => line.startsWith('|'));
  const table = lines.slice(first);
  const end = table.findIndex((line) => !line.startsWith('|'));
  return table
    .slice(2, end === -1 ? undefined : end)
    .flatMap((row) =>
      [...(row.split('|')[1] ?? '').matchAll(/`([A-Z0-9_]+)`/g)].map(
        (match) => match[1] ?? '',
      ),
    )
    .toSorted();
}

describe('deploy/runner/compose.yml', () => {
  it('holds one privileged runner that reads its .env and keeps its two volumes', async () => {
    const compose = parse(await text('deploy/runner/compose.yml')) as Record<
      string,
      unknown
    >;
    expect(compose).toEqual({
      services: {
        runner: {
          image:
            'ghcr.io/cgseb/factorydeck-runner:${FACTORYDECK_RUNNER_VERSION:-latest}',
          privileged: true,
          env_file: '.env',
          restart: 'unless-stopped',
          stop_grace_period: '30s',
          volumes: [
            'docker-data:/var/lib/docker',
            'runner-home:/home/runner',
            '/etc/hostname:/etc/host-hostname:ro',
          ],
        },
      },
      volumes: { 'docker-data': null, 'runner-home': null },
    });
  });

  it('says the home volume may be removed', async () => {
    expect(await text('deploy/runner/compose.yml')).toMatch(
      /# Optional: .*may be removed.*\n\s+- runner-home:\/home\/runner/,
    );
  });
});

describe('deploy/runner/.env.example', () => {
  it('lists every variable once, in its group', async () => {
    const groups = [...(await example())].map(([title, group]) => [
      title,
      group.map(({ name }) => name),
    ]);
    expect(groups).toEqual([
      ['Instance', ['FACTORYDECK_URL', 'FACTORYDECK_RUNNER_TOKEN']],
      [
        'Git host',
        [
          'GH_TOKEN',
          'GH_HOST',
          'GITLAB_TOKEN',
          'GITLAB_HOST',
          'GIT_USER_NAME',
          'GIT_USER_EMAIL',
        ],
      ],
      ['Issue tracker', ['LINEAR_API_KEY', 'JIRA_EMAIL', 'JIRA_API_TOKEN']],
      [
        'Agents',
        ['CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY'],
      ],
      [
        'Runner',
        [
          'FACTORYDECK_RUNNER_NAME',
          'FACTORYDECK_RUNNER_SLOTS',
          'FACTORYDECK_RUNNER_LABELS',
          'FACTORYDECK_RUNNER_VERSION',
          'FACTORYDECK_DOCKER',
        ],
      ],
      ['Skills', ['FACTORYDECK_SKILLS_SOURCE']],
    ]);
  });

  it('describes each variable and its default on the line above it', async () => {
    for (const { comment } of await variables()) {
      expect(comment).toMatch(/^# .+\. Default: .+\.( Required\.)?$/);
    }
  });

  it('leaves required variables empty and optional ones commented out', async () => {
    const all = await variables();
    const required = all.filter(({ comment }) =>
      comment.endsWith(' Required.'),
    );
    expect(required.map(({ name }) => name)).toEqual([
      'FACTORYDECK_URL',
      'FACTORYDECK_RUNNER_TOKEN',
    ]);
    expect(required.map(({ value, commented }) => [value, commented])).toEqual([
      ['', false],
      ['', false],
    ]);
    const optional = all.filter((variable) => !required.includes(variable));
    expect(optional.filter(({ commented }) => !commented)).toEqual([]);
  });

  it('writes the default of an optional variable that has one', async () => {
    const values = Object.fromEntries(
      (await variables())
        .filter(({ value }) => value !== '')
        .map(({ name, value }) => [name, value]),
    );
    expect(values).toEqual({
      GH_HOST: 'github.com',
      GITLAB_HOST: 'gitlab.com',
      FACTORYDECK_RUNNER_SLOTS: '1',
      FACTORYDECK_RUNNER_VERSION: 'latest',
      FACTORYDECK_SKILLS_SOURCE: 'CGSeb/factorydeck-skills',
    });
  });

  it('holds every variable the runner sets itself up from, and no DOCKER_HOST', async () => {
    const start = await text('scripts/runner-start.sh');
    const read = /variables=\(([^)]*)\)/.exec(start)?.[1]?.trim().split(/\s+/);
    const names = await exampleNames();
    expect(names).toEqual(expect.arrayContaining(read ?? ['missing']));
    expect(await text('deploy/runner/.env.example')).not.toContain(
      'DOCKER_HOST',
    );
  });
});

describe("the tests inside a runner's job", () => {
  it('see none of the variables of the .env, nor those the runner adds', async () => {
    expect(JOB_VARIABLES).toEqual(expect.arrayContaining(await exampleNames()));
    const env: Record<string, string | undefined> = {
      FACTORYDECK_RUNNER_TOKEN: 'fdr_synthetic',
      FACTORYDECK_RUN_ID: '2',
      DATABASE_URL: 'postgresql://checks:checks@127.0.0.1:5432/checks',
    };
    clearJobEnvironment(env);
    expect(env).toEqual({
      DATABASE_URL: 'postgresql://checks:checks@127.0.0.1:5432/checks',
    });
  });
});

describe('the documented variables', () => {
  it('match .env.example in the Variables table of docs/runner.md', async () => {
    expect(await tableNames('docs/runner.md', '### Variables')).toEqual(
      await exampleNames(),
    );
  });

  it('match .env.example in the list of docs/product/runners.md', async () => {
    expect(
      await tableNames(
        'docs/product/runners.md',
        "### The runner's environment",
      ),
    ).toEqual(await exampleNames());
  });
});

describe('docs/runner.md', () => {
  it.each([
    ['commented out', '# FACTORYDECK_RUNNER_NAME=\n'],
    ['empty', 'FACTORYDECK_RUNNER_NAME=\n'],
    ['already set', 'FACTORYDECK_RUNNER_NAME=build-1\n'],
    ['missing', ''],
  ])(
    'names each runner of one machine when the name is %s in the copied .env',
    async (_form, line) => {
      const script = /```bash\n(for name in [\s\S]*?)```/.exec(
        await text('docs/runner.md'),
      )?.[1];
      const folder = await mkdtemp(path.join(tmpdir(), 'runners-'));
      const source = path.join(folder, 'factorydeck-runner');
      await mkdir(source);
      await writeFile(path.join(source, 'compose.yml'), 'services: {}\n');
      await writeFile(
        path.join(source, '.env'),
        `FACTORYDECK_URL=https://deck.example.test\n${line}`,
      );
      await promisify(execFile)(
        'bash',
        ['-euc', `docker() { :; }\n${script ?? 'exit 1'}`],
        { cwd: folder },
      );
      for (const name of ['runner-a', 'runner-b']) {
        const env = path.join(folder, name, '.env');
        await expect(readFile(env, 'utf8')).resolves.toBe(
          `FACTORYDECK_URL=https://deck.example.test\nFACTORYDECK_RUNNER_NAME=${name}\n`,
        );
        expect((await stat(env)).mode & 0o777).toBe(0o600);
      }
      await rm(folder, { recursive: true });
    },
  );

  it('follows the order of a first deployment', async () => {
    const headings = (await text('docs/runner.md'))
      .split('\n')
      .filter((line) => line.startsWith('## '))
      .map((line) => line.slice(3));
    expect(headings).toEqual([
      'What the machine needs',
      'Create a runner token',
      'Fill in `.env`',
      'Start the runner',
      'Check the Runners page',
      'Several runners',
      'Upgrading',
      'The test stack of a project',
      'Other toolchains',
      'Without privileged mode',
    ]);
  });
});
