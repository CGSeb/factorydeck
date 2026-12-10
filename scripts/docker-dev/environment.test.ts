import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { childEnvironment } from './app.ts';

const env = {
  POSTGRES_USER: 'deck',
  POSTGRES_PASSWORD: 'secret',
  POSTGRES_DB: 'deck',
  DATABASE_URL: 'postgresql://elsewhere/db',
  FACTORYDECK_REFRESH_SECONDS: '30',
};
let project: string;

beforeEach(() => {
  project = mkdtempSync(path.join(tmpdir(), 'docker-dev-project-'));
  writeFileSync(
    path.join(project, 'package.json'),
    JSON.stringify({
      name: 'project',
      private: true,
      scripts: {
        prepare: "node -e \"require('fs').writeFileSync('prepared', '')\"",
        hello: "node -e \"require('fs').writeFileSync('hello', '')\"",
      },
    }),
  );
});

afterEach(() => {
  rmSync(project, { recursive: true, force: true });
});

function pnpm(args: string[], environment: NodeJS.ProcessEnv): number | null {
  return spawnSync('pnpm', args, {
    cwd: project,
    env: environment,
    stdio: 'ignore',
  }).status;
}

describe('the environment of every pnpm command in the container', () => {
  it('replaces the DATABASE_URL of .env and keeps the other variables', () => {
    expect(childEnvironment(env)).toMatchObject({
      DATABASE_URL: 'postgresql://deck:secret@db:5432/deck',
      FACTORYDECK_REFRESH_SECONDS: '30',
    });
  });

  it('runs no install script, so a pnpm install by hand writes no git hook', () => {
    const container = childEnvironment({ ...process.env, ...env });
    expect(pnpm(['install', '--offline'], container)).toBe(0);
    expect(existsSync(path.join(project, 'prepared'))).toBe(false);
  });

  it('still runs a script asked for by name', () => {
    const container = childEnvironment({ ...process.env, ...env });
    expect(pnpm(['hello'], container)).toBe(0);
    expect(existsSync(path.join(project, 'hello'))).toBe(true);
  });

  it('is what stops the install script, which pnpm runs otherwise', () => {
    const container = childEnvironment({ ...process.env, ...env });
    expect(
      pnpm(
        ['install', '--offline', '--config.ignore-scripts=false'],
        container,
      ),
    ).toBe(0);
    expect(existsSync(path.join(project, 'prepared'))).toBe(true);
  });
});
