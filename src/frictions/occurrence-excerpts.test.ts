import { describe, expect, it } from 'vitest';
import { CODEX } from '../ingest/codex-format.ts';
import { CLAUDE_CODE } from '../ingest/frictions.ts';
import { isShellTool } from './occurrence-excerpts.ts';

describe('isShellTool', () => {
  it('knows the shell tools of each coding agent', () => {
    expect(isShellTool(CLAUDE_CODE, 'Bash')).toBe(true);
    expect(isShellTool(CODEX, 'exec_command')).toBe(true);
    expect(isShellTool(CODEX, 'shell')).toBe(true);
    expect(isShellTool(CODEX, 'apply_patch')).toBe(false);
    expect(isShellTool(CODEX, 'Bash')).toBe(false);
    expect(isShellTool(CLAUDE_CODE, null)).toBe(false);
  });
});
