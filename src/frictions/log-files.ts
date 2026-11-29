import { text } from '../features/values.ts';
import { CODEX } from '../ingest/codex-files.ts';
import { readClaudeLine } from './claude-occurrences.ts';
import { readCodexLine } from './codex-occurrences.ts';
import { codexCalls } from './codex-results.ts';
import { logLines } from './log-lines.ts';
import { type FileReading, type LogTarget, allSettled } from './log-reading.ts';
import type { LogTexts } from './occurrence-types.ts';
import type { Row } from './threads.ts';

export interface LogLocation {
  id: number;
  target: LogTarget;
  agent: string;
  path: string;
}

export function locationOf(source: Row, key: string): LogLocation {
  return {
    id: Number(source['id'] ?? 0),
    agent: text(source['agent']),
    path: text(source['source_path']),
    target: {
      key,
      recordUuid: text(source['record_uuid']),
      position: Number(source['position'] ?? 0),
      kind: text(source['kind']),
    },
  };
}

async function readFile(
  path: string,
  agent: string,
  reading: FileReading,
): Promise<void> {
  const claudeCalls = new Map<string, string>();
  const known = codexCalls();
  try {
    for await (const line of logLines(path)) {
      if (agent === CODEX) readCodexLine(reading, known, line);
      else readClaudeLine(reading, claudeCalls, line);
      if (allSettled(reading)) return;
    }
  } catch {
    return;
  }
}

export async function readLogTexts(
  located: readonly LogLocation[],
  home: string,
): Promise<Map<string, LogTexts | null>> {
  const files = new Map<string, LogLocation[]>();
  for (const item of located) {
    const fileKey = `${item.agent}\n${item.path}`;
    files.set(fileKey, [...(files.get(fileKey) ?? []), item]);
  }
  const found = new Map<string, LogTexts | null>();
  await Promise.all(
    [...files.values()].map(async (items) => {
      const [first] = items;
      if (first === undefined || first.path === '') return;
      const reading: FileReading = {
        targets: items.map((item) => item.target),
        home,
        found: new Map(),
      };
      await readFile(first.path, first.agent, reading);
      for (const [key, texts] of reading.found) found.set(key, texts);
    }),
  );
  return found;
}
