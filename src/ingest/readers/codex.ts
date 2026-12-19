import { fileKeyOf } from '../../cli-ingest/batch.ts';
import { CODEX, codexMetaOf, parseCodexRecord } from '../codex-format.ts';
import { codexSubAgentDescription } from '../codex-task-name.ts';
import {
  type CodexState,
  codexFrictionRows,
  readCodexChunk,
} from '../codex-records.ts';
import type { CodexRows } from '../codex-reading.ts';
import { callSummary } from '../frictions.ts';
import {
  type LogRecord,
  type TurnState,
  parseLines,
  turnEnded,
} from '../records.ts';
import type { Span } from '../thread.ts';
import {
  type CodexLog,
  type CodexReaderState,
  decodeCodexState,
  freshCodexState,
} from './codex-state.ts';
import { type CodexDetails, withCodexDetails } from './friction-details.ts';
import {
  MAX_PENDING_CALLS,
  type PendingCall,
  type ReadResult,
  type ReaderInput,
  type ReaderThread,
  bufferOf,
  callMap,
  dateOf,
  fitCalls,
  isoOf,
  jsonState,
  pendingCalls,
} from './reader.ts';

export type { CodexLog } from './codex-state.ts';

export interface CodexInput extends ReaderInput {
  log: CodexLog;
}

function startState(
  input: CodexInput,
  first: LogRecord | undefined,
): CodexReaderState | undefined {
  if (input.from > 0) return decodeCodexState(input.readerState);
  return freshCodexState(
    input.log,
    first === undefined ? undefined : codexMetaOf(first),
  );
}

function threadFields(
  state: CodexReaderState,
  log: CodexLog,
): Pick<ReaderThread, 'session' | 'subAgent'> {
  const { meta } = state;
  if (log.subAgentId !== null) {
    return {
      subAgent: {
        toolUseId: '',
        agentType: meta.agentRole,
        description: codexSubAgentDescription(meta.agentPath),
        model: state.firstModel,
        cwd: log.cwd,
        gitBranch: meta.gitBranch,
        firstAt: state.firstAt,
        lastAt: state.lastAt,
      },
    };
  }
  return {
    session: {
      cwd: log.cwd,
      gitBranch: meta.gitBranch,
      gitBranches: meta.gitBranch === '' ? [] : [meta.gitBranch],
      title: '',
      firstAt: state.firstAt,
      lastAt: state.lastAt,
      turnEnded: turnEnded(state.turn),
    },
  };
}

function customPending(details: CodexDetails): PendingCall[] {
  return [...details.customCalls].flatMap(([id, name]) => {
    const input = details.inputs.get(id);
    return input === undefined || details.settled.has(id)
      ? []
      : [
          {
            id,
            name,
            program: null,
            commandHash: null,
            input,
            inputOnly: true as const,
          },
        ];
  });
}

function nextState(
  before: CodexReaderState,
  rows: CodexRows,
  read: {
    span: Span;
    turn: TurnState;
    lines: number;
    details: CodexDetails;
  },
): CodexReaderState {
  const { details } = read;
  const answered = new Set(rows.outputs.map((output) => output.callId));
  for (const call of before.toolCalls) {
    if (call.inputOnly === true && details.settled.has(call.id)) {
      answered.add(call.id);
    }
  }
  const pending = pendingCalls(before.toolCalls, rows.toolCalls, answered, {
    summarize: (call) => callSummary(call),
    inputs: details.inputs,
  });
  return {
    ...before,
    lines: before.lines + read.lines,
    firstModel: before.firstModel === '' ? rows.firstModel : before.firstModel,
    turn: read.turn,
    firstAt: isoOf(read.span.firstAt),
    lastAt: isoOf(read.span.lastAt),
    toolCalls: [...pending, ...customPending(details)].slice(
      -MAX_PENDING_CALLS,
    ),
  };
}

function usageOf(before: CodexReaderState): CodexState {
  return {
    lines: before.lines,
    model: before.model,
    usageRecords: before.usageRecords,
    lastTotal: before.lastTotal,
  };
}

function spanOf(before: CodexReaderState): Span {
  return { firstAt: dateOf(before.firstAt), lastAt: dateOf(before.lastAt) };
}

export function readCodexLog(input: CodexInput): ReadResult {
  const { log, from } = input;
  const parsed = parseLines(bufferOf(input.bytes), parseCodexRecord);
  const before = startState(input, parsed.records[0]?.record);
  if (before === undefined) return { status: 'restart' };
  const fileKey = fileKeyOf(CODEX, log.sessionId, log.subAgentId);
  const usage = usageOf(before);
  const span = spanOf(before);
  const turn = { ...before.turn };
  const rows = readCodexChunk(parsed.records, {
    source: {
      startOffset: from,
      historyStart: before.meta.historyStart,
    },
    state: usage,
    span,
    main: log.subAgentId === null ? turn : undefined,
    toolCalls: callMap(before.toolCalls),
  });
  if (rows.dropTokenCountCalls && from > 0) return { status: 'restart' };
  const details = withCodexDetails(codexFrictionRows(rows), {
    records: parsed.records,
    from,
    home: input.home,
    earlier: before.toolCalls,
  });
  const read = { span, turn, lines: parsed.lines, details };
  const state = fitCalls({
    ...nextState(before, rows, read),
    model: usage.model,
    usageRecords: usage.usageRecords,
    lastTotal: usage.lastTotal,
  });
  const readTo = from + parsed.consumed;
  const readerState = jsonState(state);
  return {
    status: 'read',
    thread: {
      fileKey,
      agent: CODEX,
      sessionId: log.sessionId,
      subAgentId: log.subAgentId,
      from,
      readTo,
      readerState,
      ...threadFields(state, log),
      apiCalls: rows.calls,
      skillLaunches: [],
      prompts: rows.prompts,
      closingLines: rows.closingLines,
    },
    frictions: details.frictions,
    readTo,
    readerState,
    skipped: parsed.skipped,
    untimed: rows.skipped,
  };
}
