import { open } from 'node:fs/promises';
import { isObject } from '../json.ts';
import { sessionFileOf } from './codex-limits.ts';

const NEWLINE = 0x0a;

export class RolloutTail {
  readonly #codexHome: string;
  readonly #threadId: string;
  #file: string | undefined;
  #offset = 0;
  #rest = Buffer.alloc(0);

  constructor(codexHome: string, threadId: string) {
    this.#codexHome = codexHome;
    this.#threadId = threadId;
  }

  async newLines(): Promise<string[]> {
    try {
      this.#file ??= await sessionFileOf(this.#codexHome, this.#threadId);
      if (this.#file === undefined) return [];
      return await this.#read(this.#file);
    } catch {
      return [];
    }
  }

  async #read(file: string): Promise<string[]> {
    const handle = await open(file, 'r');
    try {
      const { size } = await handle.stat();
      if (size < this.#offset) {
        this.#offset = 0;
        this.#rest = Buffer.alloc(0);
      }
      if (size === this.#offset) return [];
      const chunk = Buffer.alloc(size - this.#offset);
      const { bytesRead } = await handle.read(
        chunk,
        0,
        chunk.length,
        this.#offset,
      );
      this.#offset += bytesRead;
      const data = Buffer.concat([this.#rest, chunk.subarray(0, bytesRead)]);
      const end = data.lastIndexOf(NEWLINE) + 1;
      this.#rest = data.subarray(end);
      if (end === 0) return [];
      return data
        .subarray(0, end - 1)
        .toString('utf8')
        .split('\n');
    } finally {
      await handle.close();
    }
  }
}

const SUBAGENT_EVENTS = new Set(['item_started', 'item_completed']);

export function startedSubAgent(
  record: Record<string, unknown>,
  startedAt: number,
): Record<string, unknown> | undefined {
  const { payload } = record;
  if (record['type'] !== 'event_msg' || !isObject(payload)) return undefined;
  if (
    typeof payload['type'] !== 'string' ||
    !SUBAGENT_EVENTS.has(payload['type'])
  )
    return undefined;
  const { item } = payload;
  if (!isObject(item) || item['type'] !== 'SubAgentActivity') return undefined;
  if (item['kind'] !== 'started') return undefined;
  const time = Date.parse(
    typeof record['timestamp'] === 'string' ? record['timestamp'] : '',
  );
  return time < startedAt ? undefined : item;
}
