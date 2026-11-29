import { CODEX, CODEX_SHELL_TOOLS } from '../ingest/codex-files.ts';
import { SHELL_TOOLS } from '../ingest/frictions.ts';
import {
  hasMoreThan,
  headExcerpt,
  shortInput,
  tailExcerpt,
} from './log-texts.ts';
import type {
  LogTexts,
  OccurrenceTexts,
  StoredTexts,
} from './occurrence-types.ts';

export function isShellTool(agent: string, tool: string | null): boolean {
  if (tool === null) return false;
  return agent === CODEX ? CODEX_SHELL_TOOLS.has(tool) : SHELL_TOOLS.has(tool);
}

export function excerptOf(
  texts: LogTexts,
  shell: boolean,
): { texts: OccurrenceTexts; hasMore: boolean } {
  if (texts.kind === 'stop-blocked') {
    const message = headExcerpt(texts.message);
    return {
      texts: { kind: 'stop-blocked', message },
      hasMore: hasMoreThan(texts.message, message),
    };
  }
  const error = shell ? tailExcerpt(texts.output) : headExcerpt(texts.output);
  return {
    texts: {
      kind: 'tool-error',
      input: shortInput(texts.input),
      error,
      shell,
    },
    hasMore: hasMoreThan(texts.output, error),
  };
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
