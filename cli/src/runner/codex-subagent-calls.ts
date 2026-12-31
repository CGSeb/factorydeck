import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { isObject, parseObjectLine } from '../json.ts';
import type { AgentEvent } from './agent-event.ts';
import { shownCommand, taskName } from './codex-texts.ts';
import { LineReader } from './line-reader.ts';

const PREFIX = 'rollout-';
const SUFFIX = '.jsonl';
const FALLBACK_TASK = 'subagent';

interface Meta {
  id: string;
  parent: string | null;
  task: string;
  createdAt: number;
  historyStart: number | null;
}

interface Session {
  reader: LineReader;
  meta: Meta | null | undefined;
}

interface Call {
  at: number;
  command: string;
  callId: string;
}

export class CallIds {
  readonly #stdout = new Set<string>();
  readonly #files = new Set<string>();

  fromStdout(id: string): boolean {
    if (id === '') return true;
    this.#stdout.add(id);
    return !this.#files.has(id);
  }

  fromFile(id: string): boolean {
    if (this.#stdout.has(id) || this.#files.has(id)) return false;
    this.#files.add(id);
    return true;
  }
}

function at(value: unknown, ...keys: string[]): unknown {
  let current = value;
  for (const key of keys) {
    if (!isObject(current)) return undefined;
    current = current[key];
  }
  return current;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function timeOf(record: Record<string, unknown>): number {
  return Date.parse(text(record['timestamp']));
}

function metaOf(line: string | undefined): Meta | null {
  const record = line === undefined ? undefined : parseObjectLine(line);
  if (record?.['type'] !== 'session_meta') return null;
  const { payload } = record;
  const id = text(at(payload, 'id'));
  if (id === '') return null;
  const spawn = at(payload, 'source', 'subagent', 'thread_spawn');
  const ordinal = at(payload, 'subagent_history_start_ordinal');
  return {
    id,
    parent: text(at(spawn, 'parent_thread_id')) || null,
    task: taskName(text(at(spawn, 'agent_path'))) || FALLBACK_TASK,
    createdAt: timeOf(record),
    historyStart:
      typeof ordinal === 'number' && Number.isInteger(ordinal) ? ordinal : null,
  };
}

function execCall(line: string | undefined): Call | undefined {
  const record = line === undefined ? undefined : parseObjectLine(line);
  if (record?.['type'] !== 'response_item') return undefined;
  const { payload } = record;
  if (!isObject(payload) || payload['type'] !== 'function_call') {
    return undefined;
  }
  if (payload['name'] !== 'exec_command') return undefined;
  const command = text(at(parseObjectLine(text(payload['arguments'])), 'cmd'));
  if (command.trim() === '') return undefined;
  return { at: timeOf(record), command, callId: text(payload['call_id']) };
}

function isRollout(name: string): boolean {
  const base = path.basename(name);
  return base.startsWith(PREFIX) && base.endsWith(SUFFIX);
}

function inherited(meta: Meta, index: number): boolean {
  return meta.historyStart !== null && index > 0 && index < meta.historyStart;
}

function inTurn(meta: Meta, call: Call, startedAt: number): boolean {
  if (Number.isNaN(call.at) || call.at < startedAt) return false;
  if (Number.isNaN(meta.createdAt)) return meta.historyStart !== null;
  return call.at >= meta.createdAt;
}

export class SubAgentCommands {
  readonly #folder: string;
  readonly #rootId: string;
  readonly #callIds: CallIds;
  readonly #sessions = new Map<string, Session>();
  readonly #offsets = new Set<string>();

  constructor(codexHome: string, rootId: string, callIds: CallIds) {
    this.#folder = path.join(codexHome, 'sessions');
    this.#rootId = rootId;
    this.#callIds = callIds;
  }

  async newCommands(startedAt: number): Promise<AgentEvent[]> {
    await this.#discover();
    const parents = this.#parents();
    const events: AgentEvent[] = [];
    for (const session of this.#sessions.values()) {
      const { meta } = session;
      if (!meta || !this.#descends(meta.id, parents)) continue;
      try {
        events.push(...(await this.#commandsOf(session, meta, startedAt)));
      } catch {
        continue;
      }
    }
    return events;
  }

  async #discover(): Promise<void> {
    let names: string[];
    try {
      names = await readdir(this.#folder, { recursive: true });
    } catch {
      return;
    }
    for (const name of names.filter(isRollout).sort()) {
      const file = path.join(this.#folder, name);
      if (this.#sessions.has(file)) continue;
      this.#sessions.set(file, {
        reader: new LineReader(file),
        meta: undefined,
      });
    }
    for (const session of this.#sessions.values()) {
      if (session.meta !== undefined) continue;
      try {
        const [first] = await session.reader.lines(1);
        if (first !== undefined) session.meta = metaOf(first.text);
      } catch {
        continue;
      }
    }
  }

  #parents(): Map<string, Set<string | null>> {
    const parents = new Map<string, Set<string | null>>();
    for (const { meta } of this.#sessions.values()) {
      if (!meta) continue;
      const known = parents.get(meta.id) ?? new Set();
      known.add(meta.parent);
      parents.set(meta.id, known);
    }
    return parents;
  }

  #descends(id: string, parents: Map<string, Set<string | null>>): boolean {
    if (id === this.#rootId) return false;
    const visited = new Set([id]);
    let current = id;
    for (;;) {
      const known = parents.get(current);
      if (known?.size !== 1) return false;
      const [parent] = known;
      if (parent === null || parent === undefined) return false;
      if (parent === this.#rootId) return true;
      if (visited.has(parent)) return false;
      visited.add(parent);
      current = parent;
    }
  }

  async #commandsOf(
    session: Session,
    meta: Meta,
    startedAt: number,
  ): Promise<AgentEvent[]> {
    const events: AgentEvent[] = [];
    for (const { text: line, index, offset } of await session.reader.lines()) {
      const call = execCall(line);
      if (call === undefined || inherited(meta, index)) continue;
      if (!inTurn(meta, call, startedAt)) continue;
      if (!this.#isNew(meta.id, call.callId, offset)) continue;
      const shown = shownCommand(call.command);
      events.push({
        kind: 'action',
        message: `${`Run ${shown}`.trimEnd()} [${meta.task}]`,
      });
    }
    return events;
  }

  #isNew(threadId: string, callId: string, offset: number): boolean {
    if (callId !== '') return this.#callIds.fromFile(callId);
    const key = `${threadId}:${String(offset)}`;
    if (this.#offsets.has(key)) return false;
    this.#offsets.add(key);
    return true;
  }
}
