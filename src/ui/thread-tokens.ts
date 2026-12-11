import type { ThreadTokens } from '../sessions/types.ts';
import { formatTokens } from './format.ts';

export const MAIN_THREAD_LABEL = 'Main thread';
export const SUB_AGENTS_LABEL = 'Sub-agents';
export const MAIN_THREAD_COLOR = 'var(--fd-stage-ready)';
export const SUB_AGENTS_COLOR = 'var(--fd-stage-working)';

export interface ThreadPart {
  key: 'main' | 'sub';
  label: string;
  color: string;
  value: number;
  percent: number;
}

export function threadTotal({ mainThread, subAgents }: ThreadTokens): number {
  return mainThread + subAgents;
}

export function showsThreadBar(tokens: ThreadTokens): boolean {
  return threadTotal(tokens) > 0;
}

export function threadParts(tokens: ThreadTokens): ThreadPart[] {
  const total = threadTotal(tokens);
  if (total <= 0) return [];
  const parts: Omit<ThreadPart, 'percent'>[] = [
    {
      key: 'main',
      label: MAIN_THREAD_LABEL,
      color: MAIN_THREAD_COLOR,
      value: tokens.mainThread,
    },
    {
      key: 'sub',
      label: SUB_AGENTS_LABEL,
      color: SUB_AGENTS_COLOR,
      value: tokens.subAgents,
    },
  ];
  return parts
    .filter((part) => part.value > 0)
    .map((part) => ({ ...part, percent: (part.value / total) * 100 }));
}

export function threadTooltip({ mainThread, subAgents }: ThreadTokens): string {
  return `Main thread ${formatTokens(mainThread)} tokens · Sub-agents ${formatTokens(subAgents)} tokens`;
}

export function threadAccessibleText({
  mainThread,
  subAgents,
}: ThreadTokens): string {
  return `Main thread ${formatTokens(mainThread)} tokens, sub-agents ${formatTokens(subAgents)} tokens`;
}
