import { describe, expect, it } from 'vitest';
import { chunkOf } from '../../test/codex-logs.ts';
import {
  frictionOf,
  isValidBatch,
  readOrThrow,
} from '../../test/reader-parts.ts';
import { assistant, minute } from '../../test/session-logs.ts';
import { commandHash } from '../frictions.ts';
import { readClaudeCodeLog } from './claude-code.ts';
import {
  MAX_PENDING_CALLS,
  MAX_READER_STATE_BYTES,
  type PendingCall,
  stateSize,
} from './reader.ts';

const HOME = '/home/dev';
const TOKEN = `ghp_${'a1B2'.repeat(9)}`;
const SHELL_COMMAND = `cd ${HOME}/app && GITHUB_TOKEN=${TOKEN} gh pr list`;

const ctx = (uuid: string, at: number) => ({
  uuid,
  at,
  cwd: '/work/app',
  gitBranch: 'main',
});

function toolUse(id: string, name: string, input: unknown) {
  return { type: 'tool_use', id, name, input };
}

function call(uuid: string, at: number, ...content: Record<string, unknown>[]) {
  return assistant(ctx(uuid, at), {
    requestId: `req_${uuid}`,
    stopReason: 'tool_use',
    content,
  });
}

function toolError(uuid: string, at: number, id: string, text: string) {
  return {
    type: 'user',
    uuid,
    timestamp: minute(at),
    message: {
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: id, is_error: true, content: text },
      ],
    },
  };
}

function stopHook(uuid: string, at: number, entry: string) {
  return {
    type: 'system',
    uuid,
    timestamp: minute(at),
    subtype: 'stop_hook_summary',
    hookErrors: [entry],
  };
}

function readClaude(bytes: Buffer, from = 0, readerState: unknown = null) {
  return readOrThrow(
    readClaudeCodeLog({
      bytes,
      from,
      readerState,
      home: HOME,
      log: { sessionId: 's-1', subAgentId: null },
    }),
  );
}

function claudeLog(): Buffer {
  return chunkOf([
    call('a1', 1, toolUse('t-shell', 'Bash', { command: SHELL_COMMAND })),
    toolError(
      'u1',
      2,
      't-shell',
      `Exit code 1\n\u001b[31mfailed\u001b[0m for https://user:pass@db.test\nShell cwd was reset to ${HOME}/app`,
    ),
    call(
      'a2',
      3,
      toolUse('t-read', 'Read', { file_path: `${HOME}/app/.env`, apiKey: 'k' }),
    ),
    toolError(
      'u2',
      4,
      't-read',
      '<tool_use_error>File does not exist.\nLine two</tool_use_error>',
    ),
    stopHook(
      'y1',
      5,
      `[API_TOKEN=abc ${HOME}/hooks/stop.sh]: Tests failed\u0000 with sk-${'x'.repeat(24)}`,
    ),
    toolError('u3', 6, 't-never-seen', 'Exit code 1\nlost'),
  ]);
}

describe('the details of Claude Code frictions', () => {
  it('gives a failed shell command, a failed tool and a blocked stop their masked details', () => {
    const read = readClaude(claudeLog());
    expect(frictionOf(read, 'u1')).toMatchObject({
      tool: 'Bash',
      program: 'gh',
      exitCode: 1,
      commandHash: commandHash(SHELL_COMMAND),
      details: {
        shell: true,
        input: 'cd ~/app && GITHUB_TOKEN=[secret] gh pr list',
        output: 'failed for https://[secret]@db.test',
        outputHead: null,
      },
    });
    expect(frictionOf(read, 'u2')).toMatchObject({
      tool: 'Read',
      category: 'tool-misuse',
      details: {
        shell: false,
        input: '{"file_path":"~/app/.env","apiKey":"[secret]"}',
        output: 'File does not exist.\nLine two',
        outputHead: 'File does not exist.\nLine two',
      },
    });
    expect(frictionOf(read, 'y1')).toMatchObject({
      kind: 'stop-blocked',
      hookCommand: 'API_TOKEN=abc ~/hooks/stop.sh',
      details: {
        message: 'Tests failed with [secret]',
        messageHead: 'Tests failed with [secret]',
      },
    });
    expect(isValidBatch(read)).toBe(true);
  });

  it('gives a tool error whose call was never seen no details', () => {
    expect(frictionOf(readClaude(claudeLog()), 'u3')).toMatchObject({
      tool: 'unknown',
      details: null,
    });
  });

  it('keeps the input of a call whose result arrives in the next batch', () => {
    const first = chunkOf([
      call('a1', 1, toolUse('t-shell', 'Bash', { command: SHELL_COMMAND })),
    ]);
    const second = chunkOf([toolError('u1', 2, 't-shell', 'Exit code 1\nno')]);
    const before = readClaude(first);
    const after = readClaude(second, first.length, before.readerState);
    expect(frictionOf(after, 'u1')).toMatchObject({
      commandHash: commandHash(SHELL_COMMAND),
      details: {
        shell: true,
        input: 'cd ~/app && GITHUB_TOKEN=[secret] gh pr list',
        output: 'no',
      },
    });
    expect(JSON.stringify(before.readerState)).not.toContain(TOKEN);
  });

  it('gives a call from a reader state without inputs no details, with its program and hash', () => {
    const first = chunkOf([
      call('a1', 1, toolUse('t-shell', 'Bash', { command: SHELL_COMMAND })),
    ]);
    const state = readClaude(first).readerState as unknown as {
      toolCalls: PendingCall[];
    };
    const older = {
      ...state,
      toolCalls: state.toolCalls.map(({ input: _input, ...rest }) => rest),
    };
    const second = chunkOf([toolError('u1', 2, 't-shell', 'Exit code 1\nno')]);
    expect(
      frictionOf(readClaude(second, first.length, older), 'u1'),
    ).toMatchObject({
      tool: 'Bash',
      program: 'gh',
      commandHash: commandHash(SHELL_COMMAND),
      details: null,
    });
  });

  it('drops the inputs of pending calls, oldest first, before any call', () => {
    const calls = Array.from({ length: MAX_PENDING_CALLS }, (_, index) =>
      call(
        `a${String(index)}`,
        1,
        toolUse(`t-${String(index)}`, 'Bash', {
          command: `echo ${String(index)} ${'x'.repeat(3000)}`,
        }),
      ),
    );
    const state = readClaude(chunkOf(calls)).readerState as unknown as {
      toolCalls: PendingCall[];
    };
    expect(stateSize(state)).toBeLessThanOrEqual(MAX_READER_STATE_BYTES);
    expect(state.toolCalls).toHaveLength(MAX_PENDING_CALLS);
    const kept = state.toolCalls.map((pending) => pending.input !== undefined);
    expect(kept[0]).toBe(false);
    expect(kept.at(-1)).toBe(true);
    expect(kept.indexOf(true)).toBe(kept.lastIndexOf(false) + 1);
    expect(
      state.toolCalls.every((pending) => pending.commandHash !== null),
    ).toBe(true);
  });

  it('keeps the other lines of a .env written by the agent', () => {
    const read = readClaude(
      chunkOf([
        call(
          'a1',
          1,
          toolUse('t-write', 'Write', {
            file_path: `${HOME}/app/.env`,
            content: 'API_KEY=abc\nDEBUG=true\nPORT=3000',
          }),
        ),
        toolError(
          'u1',
          2,
          't-write',
          'Permission to use Write has been denied.',
        ),
      ]),
    );
    expect(frictionOf(read, 'u1')).toMatchObject({
      details: {
        input: JSON.stringify({
          file_path: '~/app/.env',
          content: 'API_KEY=[secret]\nDEBUG=true\nPORT=3000',
        }),
      },
    });
  });

  it('masks a quoted secret written to a .env, escaped in the compact JSON of its input', () => {
    const read = readClaude(
      chunkOf([
        call(
          'a1',
          1,
          toolUse('t-write', 'Write', {
            file_path: `${HOME}/app/.env`,
            content: 'DB_PASSWORD="hunter two"\nPORT=5432\n',
          }),
        ),
        toolError(
          'u1',
          2,
          't-write',
          'Permission to use Write has been denied.',
        ),
      ]),
    );
    expect(frictionOf(read, 'u1')).toMatchObject({
      details: {
        input:
          '{"file_path":"~/app/.env","content":"DB_PASSWORD=\\"[secret]\\"\\nPORT=5432\\n"}',
      },
    });
  });

  it('masks the secrets of a .mcp.json written by the agent, escaped in its input', () => {
    const content = '{\n  "apiKey": "abc def",\n  "token": "xyz"\n}';
    const read = readClaude(
      chunkOf([
        call(
          'a1',
          1,
          toolUse('t-write', 'Write', {
            file_path: `${HOME}/app/.mcp.json`,
            content,
          }),
        ),
        toolError(
          'u1',
          2,
          't-write',
          'Permission to use Write has been denied.',
        ),
      ]),
    );
    const input = frictionOf(read, 'u1').details;
    expect(input).toMatchObject({
      input: JSON.stringify({
        file_path: '~/app/.mcp.json',
        content: '{\n  "apiKey": "[secret]",\n  "token": "[secret]"\n}',
      }),
    });
  });
});
