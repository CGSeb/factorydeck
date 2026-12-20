import { isObject, parseObjectLine } from '../json.ts';
import type { AgentEvent } from './agent-event.ts';
import type {
  AgentExit,
  AgentStream,
  ProcessEnded,
  StreamTurn,
} from './adapters.ts';
import {
  type CodexLimit,
  type CodexLimitKind,
  codexHomeOf,
  codexLimit,
  usageLimitKind,
} from './codex-limits.ts';
import { RolloutTail, startedSubAgent } from './codex-rollout.ts';
import { type PathPlaces, shownPath } from './paths.ts';
import { cut, duration, firstLine, masked } from './texts.ts';

type Item = Record<string, unknown>;

const COMMAND_LENGTH = 160;
const TEXT_LENGTH = 120;
const FAILURE_LENGTH = 200;
const SHELL_CALL = /^\s*(\S+)\s+-l?c\s+/;
const SHELLS = new Set(['bash', 'sh', 'zsh']);
const WAITING_ITEMS = new Set([
  'command_execution',
  'collab_tool_call',
  'mcp_tool_call',
  'web_search',
]);
const FILE_VERBS = new Map([
  ['add', 'Write'],
  ['update', 'Edit'],
  ['delete', 'Delete'],
]);

function field(item: Item, name: string): string {
  const value = item[name];
  return typeof value === 'string' ? value : '';
}

function short(text: string, length: number): string {
  return cut(masked(firstLine(text)), length);
}

function unquoted(text: string): string {
  const first = text.at(0);
  if (text.length >= 2 && (first === "'" || first === '"')) {
    if (text.endsWith(first)) return text.slice(1, -1);
  }
  return text;
}

function wrappedScript(command: string): string | undefined {
  const call = SHELL_CALL.exec(command);
  const program = call?.[1];
  if (call === null || program === undefined) return undefined;
  const name = program.slice(program.lastIndexOf('/') + 1);
  return SHELLS.has(name) ? command.slice(call[0].length) : undefined;
}

export function shownCommand(command: string): string {
  const wrapped = wrappedScript(command);
  const inner = wrapped === undefined ? command : unquoted(wrapped.trim());
  return short(inner, COMMAND_LENGTH);
}

function errorMessage(value: unknown): string {
  return isObject(value) ? field(value, 'message') : '';
}

function labelled(label: string, message: string): AgentEvent {
  const line = short(message, FAILURE_LENGTH);
  return {
    kind: 'failure',
    message: line === '' ? label : `${label}: ${line}`,
  };
}

function spawnBanner(name: string): AgentEvent {
  return { kind: 'action', message: `Start a subagent: ${name}`.trimEnd() };
}

function turnsText(turns: number): string {
  return turns === 1 ? '1 turn' : `${String(turns)} turns`;
}

export class CodexStream implements AgentStream {
  readonly #places: PathPlaces;
  readonly #openItems = new Set<string>();
  readonly #spawnsShown = new Set<string>();
  #lastText: string | undefined;
  #turns = 0;
  #failedItself = false;
  #sessionId: string | null = null;
  #limitFailure: { kind: CodexLimitKind; message: string } | undefined;
  #limit: CodexLimit | undefined;
  #rollout: RolloutTail | undefined;

  constructor(places: PathPlaces) {
    this.#places = places;
  }

  get busy(): boolean {
    return this.#openItems.size > 0;
  }

  get result(): string | null {
    return this.#lastText ?? null;
  }

  get failedItself(): boolean {
    return this.#failedItself;
  }

  get sessionId(): string | null {
    return this.#sessionId;
  }

  get limitResetsAt(): number | null {
    return this.#limit?.resetsAt ?? null;
  }

  get claimsBlockedUntil(): number | null {
    if (this.#limitFailure?.kind !== 'account') return null;
    return this.#limit?.resetsAt ?? null;
  }

  async poll(turn: StreamTurn): Promise<AgentEvent[]> {
    const threadId = this.#sessionId;
    if (threadId === null || threadId === '') return [];
    this.#rollout ??= new RolloutTail(
      codexHomeOf(turn.env, this.#places.repo, this.#places.home),
      threadId,
    );
    const events: AgentEvent[] = [];
    for (const line of await this.#rollout.newLines()) {
      const record = parseObjectLine(line);
      const item =
        record === undefined
          ? undefined
          : startedSubAgent(record, turn.startedAt);
      if (item !== undefined) events.push(...this.#subAgent(item));
    }
    return events;
  }

  #subAgent(item: Item): AgentEvent[] {
    if (!this.#firstSpawn(field(item, 'id'))) return [];
    const agentPath = field(item, 'agent_path');
    const name = agentPath.slice(agentPath.lastIndexOf('/') + 1);
    return [spawnBanner(short(name, TEXT_LENGTH))];
  }

  #firstSpawn(id: string): boolean {
    if (id === '') return true;
    if (this.#spawnsShown.has(id)) return false;
    this.#spawnsShown.add(id);
    return true;
  }

  async settle(ended: ProcessEnded): Promise<void> {
    const failure = this.#limitFailure;
    const threadId = this.#sessionId;
    if (ended.code === 0 || failure === undefined) return;
    if (threadId === null || threadId === '') return;
    this.#limit = await codexLimit({
      codexHome: codexHomeOf(ended.env, this.#places.repo, this.#places.home),
      threadId,
      ...failure,
      startedAt: ended.startedAt,
      exitedAt: ended.exitedAt,
    });
  }

  endEvents(exit: AgentExit): AgentEvent[] {
    const verb = exit.succeeded ? 'Finished' : 'Stopped';
    return [
      {
        kind: 'summary',
        message: `${verb} after ${turnsText(this.#turns)} in ${duration(exit.ms)}`,
      },
      ...(this.#limit === undefined ? [] : [this.#limit.notice]),
    ];
  }

  eventsOf(line: string): AgentEvent[] {
    const record = parseObjectLine(line);
    if (record === undefined) return [];
    switch (record['type']) {
      case 'thread.started':
        if (
          this.#sessionId === null &&
          typeof record['thread_id'] === 'string'
        ) {
          this.#sessionId = record['thread_id'];
        }
        return [{ kind: 'text', message: 'Codex started' }];
      case 'turn.completed':
        this.#turns += 1;
        this.#openItems.clear();
        return [];
      case 'turn.failed':
        return this.#turnFailed(errorMessage(record['error']));
      case 'error':
        this.#failedItself = true;
        return [labelled('Error', field(record, 'message'))];
      case 'item.started':
        return this.#started(record['item']);
      case 'item.updated':
        return this.#updated(record['item']);
      case 'item.completed':
        return this.#completed(record['item']);
      default:
        return [];
    }
  }

  #turnFailed(message: string): AgentEvent[] {
    this.#failedItself = true;
    this.#openItems.clear();
    const kind = usageLimitKind(message);
    if (kind !== undefined) this.#limitFailure = { kind, message };
    return [labelled('Stopped', message)];
  }

  #started(item: unknown): AgentEvent[] {
    if (!isObject(item)) return [];
    const id = field(item, 'id');
    if (id !== '' && WAITING_ITEMS.has(field(item, 'type'))) {
      this.#openItems.add(id);
    }
    switch (item['type']) {
      case 'command_execution':
        return [
          {
            kind: 'action',
            message: `Run ${shownCommand(field(item, 'command'))}`.trimEnd(),
          },
        ];
      case 'todo_list':
        return [{ kind: 'action', message: 'Update the plan' }];
      case 'collab_tool_call':
        return this.#spawn(item);
      default:
        return [];
    }
  }

  #updated(item: unknown): AgentEvent[] {
    if (!isObject(item) || item['type'] !== 'todo_list') return [];
    return [{ kind: 'action', message: 'Update the plan' }];
  }

  #spawn(item: Item): AgentEvent[] {
    if (field(item, 'tool') !== 'spawn_agent') return [];
    if (!this.#firstSpawn(field(item, 'id'))) return [];
    return [spawnBanner(short(field(item, 'prompt'), TEXT_LENGTH))];
  }

  #completed(item: unknown): AgentEvent[] {
    if (!isObject(item)) return [];
    this.#openItems.delete(field(item, 'id'));
    switch (item['type']) {
      case 'agent_message':
        return this.#message(item);
      case 'command_execution':
        return this.#commandEnd(item);
      case 'file_change':
        return this.#fileChange(item);
      case 'web_search':
        return [
          {
            kind: 'action',
            message:
              `Search the web for ${short(field(item, 'query'), TEXT_LENGTH)}`.trimEnd(),
          },
        ];
      case 'mcp_tool_call':
        return this.#mcp(item);
      case 'collab_tool_call':
        return this.#spawn(item);
      case 'error':
        return [labelled('Error', field(item, 'message'))];
      default:
        return [];
    }
  }

  #message(item: Item): AgentEvent[] {
    const text = field(item, 'text').trim();
    if (text === '') return [];
    this.#lastText = text;
    return [{ kind: 'text', message: text }];
  }

  #commandEnd(item: Item): AgentEvent[] {
    const code = item['exit_code'];
    if (typeof code !== 'number' || code === 0) return [];
    return [{ kind: 'failure', message: `failed with status ${String(code)}` }];
  }

  #fileChange(item: Item): AgentEvent[] {
    const changes = Array.isArray(item['changes']) ? item['changes'] : [];
    const failed = item['status'] === 'failed';
    const events: AgentEvent[] = [];
    for (const change of changes as unknown[]) {
      if (!isObject(change)) continue;
      const verb = FILE_VERBS.get(field(change, 'kind'));
      const file = field(change, 'path');
      if (verb === undefined || file === '') continue;
      const action = `${verb} ${shownPath(file, this.#places)}`;
      events.push(
        failed
          ? { kind: 'failure', message: `failed: ${action}` }
          : { kind: 'action', message: action },
      );
    }
    return events;
  }

  #mcp(item: Item): AgentEvent[] {
    const action = `Use ${field(item, 'server')} ${field(item, 'tool')}`;
    const events: AgentEvent[] = [
      { kind: 'action', message: action.trimEnd() },
    ];
    const { error } = item;
    if (isObject(error))
      events.push(labelled('failed', field(error, 'message')));
    return events;
  }
}
