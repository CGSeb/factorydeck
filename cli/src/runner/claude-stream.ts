import type { AgentEvent } from './agent-event.ts';
import type { AgentStream } from './adapters.ts';
import type { PathPlaces } from './paths.ts';
import { RateLimits, rateLimitNotice } from './rate-limits.ts';
import { cut, duration, firstLine, masked } from './texts.ts';
import { toolAction } from './tool-actions.ts';

type Item = Record<string, unknown>;

const FAILURE_LENGTH = 200;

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

function contentOf(record: Item): Item[] {
  const { message } = record;
  if (!isItem(message) || !Array.isArray(message['content'])) return [];
  return (message['content'] as unknown[]).filter(isItem);
}

function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const texts = (content as unknown[])
    .filter(isItem)
    .map((part) => part['text'])
    .filter((text) => typeof text === 'string');
  return texts.join('\n');
}

function numberOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function summaryOf(record: Item): string {
  const turns = String(numberOf(record['num_turns']));
  const took = duration(numberOf(record['duration_ms']));
  const subtype =
    typeof record['subtype'] === 'string' ? record['subtype'] : 'error';
  if (record['is_error'] === true || subtype !== 'success') {
    return `Stopped (${subtype}) after ${turns} turns in ${took}`;
  }
  const cost = record['total_cost_usd'];
  const costText =
    typeof cost === 'number' && Number.isFinite(cost)
      ? `, $${cost.toFixed(2)}`
      : '';
  return `Finished after ${turns} turns in ${took}${costText}`;
}

export class ClaudeStream implements AgentStream {
  readonly #places: PathPlaces;
  readonly #openTools = new Set<string>();
  readonly #limits = new RateLimits();
  #result: string | undefined;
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
    return this.#result ?? this.#lastText ?? null;
  }

  get failedItself(): boolean {
    return this.#failedItself;
  }

  get sessionId(): string | null {
    return this.#sessionId;
  }

  get limitResetsAt(): number | null {
    return this.#limits.stoppedUntil;
  }

  get claimsBlockedUntil(): number | null {
    return this.#limits.accountUntil;
  }

  endEvents(): AgentEvent[] {
    return [];
  }

  eventsOf(line: string): AgentEvent[] {
    const record = parsedLine(line);
    if (record === undefined) return [];
    const session = record['session_id'];
    if (this.#sessionId === null && typeof session === 'string') {
      this.#sessionId = session;
    }
    switch (record['type']) {
      case 'system':
        return this.#system(record);
      case 'assistant':
        return this.#assistant(record);
      case 'user':
        return this.#user(record);
      case 'rate_limit_event':
        this.#limits.see(record);
        return rateLimitNotice(record);
      case 'result':
        return this.#resultEvent(record);
      default:
        return [];
    }
  }

  #system(record: Item): AgentEvent[] {
    const { model } = record;
    if (record['subtype'] !== 'init' || typeof model !== 'string') return [];
    if (model.trim() === '') return [];
    return [{ kind: 'text', message: `Claude Code started with ${model}` }];
  }

  #assistant(record: Item): AgentEvent[] {
    const events: AgentEvent[] = [];
    for (const block of contentOf(record)) {
      const event = this.#block(block);
      if (event !== undefined) events.push(event);
    }
    return events;
  }

  #block(block: Item): AgentEvent | undefined {
    if (block['type'] === 'text' && typeof block['text'] === 'string') {
      const text = block['text'].trim();
      if (text === '') return undefined;
      this.#lastText = text;
      return { kind: 'text', message: text };
    }
    if (block['type'] !== 'tool_use' || typeof block['name'] !== 'string') {
      return undefined;
    }
    if (typeof block['id'] === 'string') this.#openTools.add(block['id']);
    const input = isItem(block['input']) ? block['input'] : {};
    return {
      kind: 'action',
      message: toolAction(block['name'], input, this.#places),
    };
  }

  #user(record: Item): AgentEvent[] {
    const events: AgentEvent[] = [];
    for (const block of contentOf(record)) {
      if (block['type'] !== 'tool_result') continue;
      const id = block['tool_use_id'];
      if (typeof id === 'string') this.#openTools.delete(id);
      if (block['is_error'] !== true) continue;
      const line = cut(
        masked(firstLine(resultText(block['content']))),
        FAILURE_LENGTH,
      );
      events.push({ kind: 'failure', message: `failed: ${line}` });
    }
    return events;
  }

  #resultEvent(record: Item): AgentEvent[] {
    if (typeof record['result'] === 'string') this.#result = record['result'];
    if (record['is_error'] === true || record['subtype'] !== 'success') {
      this.#failedItself = true;
    }
    return [{ kind: 'summary', message: summaryOf(record) }];
  }
}
