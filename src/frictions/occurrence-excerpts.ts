import { CODEX, CODEX_SHELL_TOOLS } from '../ingest/codex-format.ts';
import { SHELL_TOOLS } from '../ingest/frictions.ts';
import {
  hasMoreThan,
  headExcerpt,
  shortInput,
  tailExcerpt,
} from './log-texts.ts';
import type { OccurrenceTexts, StoredTexts } from './occurrence-types.ts';

export function isShellTool(agent: string, tool: string | null): boolean {
  if (tool === null) return false;
  return agent === CODEX ? CODEX_SHELL_TOOLS.has(tool) : SHELL_TOOLS.has(tool);
}

export function storedExcerpt(stored: StoredTexts): {
  texts: OccurrenceTexts;
  hasMore: boolean;
} {
  if (stored.kind === 'stop-blocked') {
    const message = headExcerpt(stored.messageHead ?? stored.message);
    return {
      texts: { kind: 'stop-blocked', message },
      hasMore: hasMoreThan(stored.message, message),
    };
  }
  const error = stored.shell
    ? tailExcerpt(stored.output)
    : headExcerpt(stored.outputHead ?? stored.output);
  return {
    texts: {
      kind: 'tool-error',
      input: shortInput(stored.input),
      error,
      shell: stored.shell,
    },
    hasMore: hasMoreThan(stored.output, error),
  };
}

export function storedOutput(stored: StoredTexts): string {
  return stored.kind === 'stop-blocked' ? stored.message : stored.output;
}
