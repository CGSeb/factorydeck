import { describe, expect, it } from 'vitest';
import {
  chunkOf,
  event,
  item,
  sessionMeta,
  shellCall,
} from '../../test/codex-logs.ts';
import {
  frictionOf,
  isValidBatch,
  readOrThrow,
} from '../../test/reader-parts.ts';
import { commandHash } from '../frictions.ts';
import { type CodexLog, readCodexLog } from './codex.ts';

const HOME = '/home/dev';
const CODEX_LOG: CodexLog = {
  sessionId: 'root',
  subAgentId: null,
  cwd: '/work/app',
};

function readCodex(bytes: Buffer, from = 0, readerState: unknown = null) {
  return readOrThrow(
    readCodexLog({ bytes, from, readerState, home: HOME, log: CODEX_LOG }),
  );
}

function codexOutput(at: number, callId: string, text: string) {
  return item(at, {
    type: 'function_call_output',
    call_id: callId,
    output: JSON.stringify({ output: text, metadata: { exit_code: 1 } }),
  });
}

function codexLog(): Buffer {
  return chunkOf([
    sessionMeta({ id: 'root' }),
    shellCall(1, 'c1', ['pnpm', 'deploy', '--token', 'abc']),
    codexOutput(
      2,
      'c1',
      `Exit code: 1\nWall time: 1.2 seconds\nOutput:\nboom in ${HOME}/app`,
    ),
    event(3, {
      type: 'item_completed',
      item: {
        type: 'McpToolCall',
        id: 'm1',
        server: 'docs',
        tool: 'search',
        status: 'completed',
        arguments: { query: 'cart', apiKey: 'k' },
        result: {
          content: [{ type: 'text', text: 'Not found' }],
          isError: true,
        },
      },
    }),
    event(4, {
      type: 'patch_apply_end',
      call_id: 'p1',
      success: false,
      stderr: 'conflict',
    }),
  ]);
}

describe('the details of Codex frictions', () => {
  it('gives a failed shell command and a failed MCP call their masked details', () => {
    const read = readCodex(codexLog());
    expect(frictionOf(read, 'call:c1')).toMatchObject({
      tool: 'shell',
      program: 'pnpm',
      commandHash: commandHash('pnpm deploy --token abc'),
      details: {
        shell: true,
        input: 'pnpm deploy --token [secret]',
        output: 'boom in ~/app',
        outputHead: null,
      },
    });
    expect(frictionOf(read, 'call:m1')).toMatchObject({
      tool: 'mcp__docs__search',
      details: {
        shell: false,
        input: '{"query":"cart","apiKey":"[secret]"}',
        output: 'Not found',
        outputHead: 'Not found',
      },
    });
    expect(isValidBatch(read)).toBe(true);
  });

  it('gives a patch without a known input no details', () => {
    expect(frictionOf(readCodex(codexLog()), 'call:p1')).toMatchObject({
      tool: 'apply_patch',
      details: null,
    });
  });

  it('keeps the input of a call whose output arrives in the next batch', () => {
    const first = chunkOf([
      sessionMeta({ id: 'root' }),
      shellCall(1, 'c1', ['pnpm', 'deploy', '--token', 'abc']),
    ]);
    const second = chunkOf([codexOutput(2, 'c1', 'boom')]);
    const before = readCodex(first);
    const after = readCodex(second, first.length, before.readerState);
    expect(frictionOf(after, 'call:c1')).toMatchObject({
      tool: 'shell',
      details: { input: 'pnpm deploy --token [secret]', output: 'boom' },
    });
  });

  it('keeps the input of a custom tool call whose patch fails in the next batch, until it is settled', () => {
    const patch = '*** Begin Patch\n+API_KEY=abc\n*** End Patch';
    const first = chunkOf([
      sessionMeta({ id: 'root' }),
      item(1, {
        type: 'custom_tool_call',
        name: 'apply_patch',
        call_id: 'p1',
        input: patch,
      }),
    ]);
    const second = chunkOf([
      event(2, {
        type: 'patch_apply_end',
        call_id: 'p1',
        success: false,
        stderr: 'conflict',
      }),
    ]);
    const before = readCodex(first);
    expect(before.readerState).toMatchObject({
      toolCalls: [{ id: 'p1', inputOnly: true }],
    });
    const after = readCodex(second, first.length, before.readerState);
    expect(frictionOf(after, 'call:p1')).toMatchObject({
      tool: 'apply_patch',
      details: {
        shell: false,
        input: '*** Begin Patch\n+API_KEY=[secret]\n*** End Patch',
        output: 'conflict',
      },
    });
    expect(after.readerState).toMatchObject({ toolCalls: [] });
  });
});
