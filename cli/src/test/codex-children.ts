import { appendFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach } from 'vitest';
import { CodexStream } from '../runner/codex-stream.ts';
import { useSecretValues } from '../runner/texts.ts';
import { codexPlaces, started } from './codex-fixtures.ts';
import { ROLLOUT_THREAD, childMeta } from './codex-rollout-fixtures.ts';

export const STARTED_AT = Date.UTC(2026, 0, 2, 3, 4, 5);

export interface ChildrenTest {
  write: (file: string, ...records: (object | string)[]) => Promise<void>;
  stream: (root?: string) => CodexStream;
  polled: (codex: CodexStream, startedAt?: number) => Promise<string[]>;
  stdout: (codex: CodexStream, item: object) => string[];
}

export function childrenTest(): ChildrenTest {
  let codexHome = '';
  beforeEach(async () => {
    codexHome = await mkdtemp(path.join(tmpdir(), 'factorydeck-children-'));
  });
  afterEach(async () => {
    useSecretValues({});
    await rm(codexHome, { recursive: true, force: true });
  });
  return {
    async write(file, ...records) {
      const target = path.join(codexHome, 'sessions', file);
      await mkdir(path.dirname(target), { recursive: true });
      const text = records
        .map((record) =>
          typeof record === 'string' ? record : `${JSON.stringify(record)}\n`,
        )
        .join('');
      await appendFile(target, text);
    },
    stream(root = ROLLOUT_THREAD) {
      const codex = new CodexStream(codexPlaces);
      codex.eventsOf(
        JSON.stringify({ type: 'thread.started', thread_id: root }),
      );
      return codex;
    },
    async polled(codex, startedAt = STARTED_AT) {
      const events = await codex.poll({
        startedAt,
        env: { CODEX_HOME: codexHome },
      });
      return events.map((event) => `${event.kind}: ${event.message}`);
    },
    stdout(codex, item) {
      return codex
        .eventsOf(JSON.stringify(started(item)))
        .map((event) => `${event.kind}: ${event.message}`);
    },
  };
}

export const helper = (extra: object = {}): object =>
  childMeta({ id: 'child-a', agentPath: '/root/helper', ...extra });
