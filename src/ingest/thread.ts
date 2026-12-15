import type {
  BatchApiCall,
  BatchClosingLine,
  BatchPrompt,
  BatchSkillLaunch,
} from '../cli-ingest/batch.ts';
import {
  type LogRecord,
  type TurnState,
  closingLineOf,
  isSidechain,
  isSlashSkillInstructions,
  isTypedPrompt,
  nextTurnState,
  skillCalls,
  slashCommandOf,
  stringOf,
  timestampOf,
  usageOf,
} from './records.ts';

export const MAX_BRANCHES = 100;

/** First and last record times of a session or a sub-agent. */
export interface Span {
  firstAt: Date | null;
  lastAt: Date | null;
}

/** What the main thread of a session tells about it, carried from one read to the next. */
export interface MainThread extends TurnState {
  cwd: string | null;
  cwdFromMain: boolean;
  gitBranch: string;
  gitBranches: string[];
  title: string;
  slash: PendingSlash | null;
}

export interface PendingSlash {
  promptId: string;
  launch: BatchSkillLaunch;
}

/** Records of one file, in the shapes of the batch. */
export interface ThreadRows {
  calls: BatchApiCall[];
  launches: BatchSkillLaunch[];
  prompts: BatchPrompt[];
  closingLines: BatchClosingLine[];
  /** User and assistant records without a valid timestamp: skipped, and counted. */
  skipped: number;
  /** First working directory of the records, for a session whose main log has none. */
  cwd: string | null;
  gitBranch: string | null;
}

interface Entry {
  record: LogRecord;
  at: Date | undefined;
  iso: string | undefined;
  uuid: string;
  position: number;
}

/** Record types that must carry a timestamp to be stored. */
const TIMED_TYPES: ReadonlySet<string> = new Set(['user', 'assistant']);

function nonEmpty(value: string | undefined): string | null {
  return value === undefined || value === '' ? null : value;
}

/**
 * Turns the records of a file into rows, widening `span` with their times. `startOffset` is the
 * byte offset of the chunk in the file, to name records without a `uuid`. `main` is the
 * session's main thread state when the file is a main session log, updated in place.
 */
export function readThread(
  records: readonly { record: LogRecord; offset: number }[],
  startOffset: number,
  span: Span,
  main: MainThread | undefined,
): ThreadRows {
  const rows: ThreadRows = {
    calls: [],
    launches: [],
    prompts: [],
    closingLines: [],
    skipped: 0,
    cwd: null,
    gitBranch: null,
  };
  const commands = new Map<string, BatchSkillLaunch>();
  if (main?.slash != null) commands.set(main.slash.promptId, main.slash.launch);
  for (const { record, offset } of records) {
    const position = startOffset + offset;
    const at = timestampOf(record);
    const entry: Entry = {
      record,
      at,
      iso: at?.toISOString(),
      uuid: stringOf(record, 'uuid') ?? `offset:${String(position)}`,
      position,
    };
    if (entry.at === undefined && TIMED_TYPES.has(record.type)) {
      rows.skipped += 1;
      continue;
    }
    readCwd(record, rows);
    collectAssistant(entry, span, rows);
    if (main !== undefined && !isSidechain(record)) {
      readMainRecord(main, entry, rows, commands);
    }
  }
  if (main !== undefined) main.slash = lastPending(commands);
  return rows;
}

function lastPending(
  commands: ReadonlyMap<string, BatchSkillLaunch>,
): PendingSlash | null {
  const last = [...commands].at(-1);
  return last === undefined ? null : { promptId: last[0], launch: last[1] };
}

function readCwd(record: LogRecord, rows: ThreadRows): void {
  const cwd = nonEmpty(stringOf(record, 'cwd'));
  if (cwd !== null) {
    rows.cwd ??= cwd;
    rows.gitBranch = stringOf(record, 'gitBranch') ?? '';
  }
}

function collectAssistant(
  { record, at, iso, uuid }: Entry,
  span: Span,
  rows: ThreadRows,
): void {
  if (at === undefined || iso === undefined) {
    return;
  }
  if (span.firstAt === null || at < span.firstAt) {
    span.firstAt = at;
  }
  if (span.lastAt === null || at > span.lastAt) {
    span.lastAt = at;
  }
  const usage = usageOf(record);
  if (usage !== undefined) {
    rows.calls.push({
      requestKey: usage.requestKey,
      at: iso,
      model: usage.model,
      inputTokens: usage.input,
      cacheWriteTokens: usage.cacheWrite,
      cacheReadTokens: usage.cacheRead,
      outputTokens: usage.output,
    });
  }
  for (const skill of skillCalls(record)) {
    rows.launches.push({ recordId: uuid, at: iso, skill });
  }
}

function readMainRecord(
  main: MainThread,
  entry: Entry,
  rows: ThreadRows,
  commands: Map<string, BatchSkillLaunch>,
): void {
  const { record, iso: at, uuid, position } = entry;
  readContext(main, record);
  const line = closingLineOf(record);
  if (at !== undefined && line !== undefined) {
    rows.closingLines.push({ recordId: uuid, at, position, line });
  }
  Object.assign(main, nextTurnState(main, record));
  const promptId = stringOf(record, 'promptId') ?? null;
  if (at !== undefined && isTypedPrompt(record)) {
    const command = slashCommandOf(record) ?? null;
    rows.prompts.push({ recordId: uuid, at, promptId, command });
    if (command !== null && promptId !== null) {
      commands.delete(promptId);
      commands.set(promptId, { recordId: uuid, at, skill: command });
    }
  }
  if (promptId !== null && isSlashSkillInstructions(record)) {
    const launch = commands.get(promptId);
    if (launch !== undefined) {
      rows.launches.push(launch);
      commands.delete(promptId);
    }
  }
}

function readContext(main: MainThread, record: LogRecord): void {
  if (record.type === 'custom-title') {
    main.title = stringOf(record, 'customTitle') ?? main.title;
    return;
  }
  const cwd = stringOf(record, 'cwd');
  if (cwd === undefined) {
    return;
  }
  if (!main.cwdFromMain && cwd !== '') {
    main.cwd = cwd;
    main.cwdFromMain = true;
  }
  main.gitBranch = stringOf(record, 'gitBranch') ?? '';
  if (
    main.gitBranch !== '' &&
    !main.gitBranches.includes(main.gitBranch) &&
    main.gitBranches.length < MAX_BRANCHES
  ) {
    main.gitBranches = [...main.gitBranches, main.gitBranch];
  }
}
