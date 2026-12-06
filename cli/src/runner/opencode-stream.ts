import type { AgentEvent } from './agent-event.ts';
import type { AgentExit, AgentStream } from './adapters.ts';
import { type PathPlaces, shownPath } from './paths.ts';
import { cut, duration, firstLine, masked } from './texts.ts';

type Item = Record<string, unknown>;

const COMMAND_LENGTH = 160;
const PATTERN_LENGTH = 120;
const FAILURE_LENGTH = 200;
const OPEN_STATUSES = new Set(['running', 'pending', 'streaming']);

function isItem(value: unknown): value is Item {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parsedLine(line: string): Item | undefined {
  try {
    const value: unknown = JSON.parse(line);
    return isItem(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

function field(item: Item, name: string): string {
  const value = item[name];
  return typeof value === 'string' ? value : '';
}

function short(text: string, length: number): string {
  return cut(masked(firstLine(text)), length);
}

function stepsText(steps: number): string {
  return steps === 1 ? '1 step' : `${String(steps)} steps`;
}

const PATH_TOOLS = new Map([
  ['read', ['Read', 'path'] as const],
  ['edit', ['Edit', 'path'] as const],
  ['write', ['Write', 'path'] as const],
]);

const PATTERN_TOOLS = new Map([
  ['glob', ['Find', 'pattern'] as const],
  ['grep', ['Search for', 'pattern'] as const],
]);

const PROMPT_TOOLS = new Map([
  ['websearch', ['Search the web for', 'query'] as const],
  ['subagent', ['Start a subagent:', 'prompt'] as const],
]);

function toolAction(tool: string, input: Item, places: PathPlaces): string {
  if (tool === 'shell') {
    return `Run ${short(field(input, 'command'), COMMAND_LENGTH)}`.trimEnd();
  }
  const pathTool = PATH_TOOLS.get(tool);
  if (pathTool !== undefined) {
    const file = field(input, pathTool[1]);
    const shown = file === '' ? '' : ` ${shownPath(file, places)}`;
    return `${pathTool[0]}${shown}`;
  }
  const patternTool = PATTERN_TOOLS.get(tool);
  if (patternTool !== undefined) {
    return `${patternTool[0]} ${short(field(input, patternTool[1]), PATTERN_LENGTH)}`;
  }
  const promptTool = PROMPT_TOOLS.get(tool);
  if (promptTool !== undefined) {
    return `${promptTool[0]} ${short(field(input, promptTool[1]), PATTERN_LENGTH)}`;
  }
  if (tool === 'webfetch') return `Fetch ${field(input, 'url')}`;
  if (tool === 'todo') return 'Update the plan';
  return `Use ${tool}`;
}

export class OpenCodeStream implements AgentStream {
  readonly #places: PathPlaces;
  readonly #openTools = new Set<string>();
  #steps = 0;
  #lastText: string | undefined;
  #failedItself = false;
  #sessionId: string | null = null;

  constructor(places: PathPlaces) {
    this.#places = places;
  }

  get busy(): boolean {
    return this.#openTools.size > 0;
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

  endEvents(exit: AgentExit): AgentEvent[] {
    const verb = exit.succeeded ? 'Finished' : 'Stopped';
    return [
      {
        kind: 'summary',
        message: `${verb} after ${stepsText(this.#steps)} in ${duration(exit.ms)}`,
      },
    ];
  }

  eventsOf(line: string): AgentEvent[] {
    const record = parsedLine(line);
    if (record === undefined) return [{ kind: 'text', message: line }];
    const session = record['sessionID'];
    if (this.#sessionId === null && typeof session === 'string') {
      this.#sessionId = session;
    }
    switch (record['type']) {
      case 'text':
        return this.#text(record, line);
      case 'tool_use':
        return this.#tool(record, line);
      case 'error':
        this.#failedItself = true;
        return [{ kind: 'failure', message: this.#error(record) }];
      case 'retry':
        return [this.#retry(record)];
      case 'background_wait':
        return [this.#waiting(record)];
      case 'step_start':
        this.#steps += 1;
        return [];
      case 'step_finish':
        return [];
      default:
        return [{ kind: 'text', message: line }];
    }
  }

  #text(record: Item, line: string): AgentEvent[] {
    const { part } = record;
    if (!isItem(part) || part['type'] !== 'text') {
      return [{ kind: 'text', message: line }];
    }
    const text = field(part, 'text').trim();
    if (text === '') return [];
    this.#lastText = text;
    return [{ kind: 'text', message: text }];
  }

  #tool(record: Item, line: string): AgentEvent[] {
    const { part } = record;
    if (!isItem(part) || part['type'] !== 'tool') {
      return [{ kind: 'text', message: line }];
    }
    const state = isItem(part['state']) ? part['state'] : {};
    const status = field(state, 'status');
    const id = field(part, 'id');
    if (OPEN_STATUSES.has(status)) {
      if (id !== '') this.#openTools.add(id);
    } else {
      this.#openTools.delete(id);
    }
    if (status === 'error') {
      const message = short(field(state, 'error'), FAILURE_LENGTH);
      return [
        {
          kind: 'failure',
          message: message === '' ? 'failed' : `failed: ${message}`,
        },
      ];
    }
    const input = isItem(state['input']) ? state['input'] : {};
    return [
      {
        kind: 'action',
        message: toolAction(field(part, 'tool'), input, this.#places).trimEnd(),
      },
    ];
  }

  #error(record: Item): string {
    const { error } = record;
    const message = isItem(error) ? field(error, 'message') : '';
    const line = short(message, FAILURE_LENGTH);
    return line === '' ? 'Error' : `Error: ${line}`;
  }

  #retry(record: Item): AgentEvent {
    const attempt = record['attempt'];
    const count =
      typeof attempt === 'number' && Number.isFinite(attempt)
        ? String(attempt)
        : '';
    const { error } = record;
    const message = isItem(error) ? field(error, 'message') : '';
    const line = short(message, FAILURE_LENGTH);
    const base = count === '' ? 'Retrying' : `Retrying (attempt ${count})`;
    return {
      kind: 'notice',
      message: line === '' ? base : `${base}: ${line}`,
    };
  }

  #waiting(record: Item): AgentEvent {
    const jobs = Array.isArray(record['jobs']) ? record['jobs'].length : 0;
    return {
      kind: 'notice',
      message: `Waiting for ${String(jobs)} background ${jobs === 1 ? 'job' : 'jobs'}`,
    };
  }
}
