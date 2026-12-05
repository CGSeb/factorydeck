import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const root = path.resolve(import.meta.dirname, '..');

interface Service {
  image: string;
  init?: boolean;
  command: string[];
  ports: string[];
  volumes?: string[];
  extra_hosts?: string[];
  environment?: Record<string, string>;
  healthcheck: { test: string[]; interval: string; retries: number };
}

interface Stack {
  services: { db: Service; browser: Service };
  volumes?: unknown;
}

interface Factory {
  checks: { services: { stack: string; stack_env: Record<string, string> } };
}

async function yaml<T>(file: string): Promise<T> {
  return parse(await readFile(path.join(root, file), 'utf8')) as T;
}

async function factoryServices(): Promise<Factory['checks']['services']> {
  return (await yaml<Factory>('docs/agents/factory.yml')).checks.services;
}

async function stack(): Promise<Stack> {
  return yaml<Stack>((await factoryServices()).stack);
}

const { version } = createRequire(import.meta.url)(
  'playwright/package.json',
) as { version: string };

describe("FactoryDeck's test stack", () => {
  it('runs a throwaway PostgreSQL 18 set up like the development one', async () => {
    const { services, volumes } = await stack();
    const development = (
      await yaml<{ services: { db: Service } }>('docker-compose.yml')
    ).services.db;
    const { db } = services;
    expect(db.image).toBe('postgres:18');
    expect(db.init).toBe(true);
    expect(db.command).toEqual([
      ...development.command,
      '-c',
      'fsync=off',
      '-c',
      'full_page_writes=off',
      '-c',
      'synchronous_commit=off',
    ]);
    expect(db.command).toContain('max_connections=300');
    const durability = /fsync|full_page_writes|synchronous_commit/;
    expect(development.command.join(' ')).not.toMatch(durability);
    expect(db.healthcheck).toEqual({
      ...development.healthcheck,
      test: ['CMD-SHELL', 'pg_isready -U checks -d checks'],
    });
    expect(db.environment).toEqual({
      POSTGRES_DB: 'checks',
      POSTGRES_USER: 'checks',
      POSTGRES_PASSWORD: 'checks',
    });
    expect(db.volumes).toBeUndefined();
    expect(volumes).toBeUndefined();
  });

  it('publishes container ports only', async () => {
    const { services } = await stack();
    expect(services.db.ports).toEqual(['5432']);
    expect(services.browser.ports).toEqual(['3000']);
  });

  it("runs the browser server of the repository's playwright version", async () => {
    const { browser } = (await stack()).services;
    expect(browser.image).toBe(
      `mcr.microsoft.com/playwright:v${version}-noble`,
    );
    expect(browser.command).toEqual(
      expect.arrayContaining([`playwright@${version}`, 'run-server']),
    );
    expect(browser.extra_hosts).toEqual(['host.docker.internal:host-gateway']);
    expect(browser.healthcheck.test.length).toBeGreaterThan(1);
  });

  it('gives a job the addresses of its services', async () => {
    expect((await factoryServices()).stack_env).toEqual({
      DATABASE_URL: 'postgresql://checks:checks@${db:5432}/checks',
      PLAYWRIGHT_WS_ENDPOINT: 'ws://${browser:3000}/',
    });
  });

  it('needs no file or variable a clone lacks', async () => {
    const text = await readFile(
      path.join(root, (await factoryServices()).stack),
      'utf8',
    );
    expect(text).not.toMatch(/env_file|container_name|\$\{/);
  });
});
