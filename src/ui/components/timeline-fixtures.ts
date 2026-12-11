import { createElement } from 'react';
import { roleColors } from '../design/palette.ts';
import {
  formatDateTime,
  formatDuration,
  formatTime,
  formatTokens,
} from '../format.ts';
import { countsOf } from './chart-fixtures.ts';
import type {
  TimelineHeadings,
  TimelineSpan,
  TimelineSubAgent,
} from './SubAgentTimeline.tsx';
import { TokenAmount } from './TokenAmount.tsx';

const START = new Date(2026, 2, 4, 14, 0).getTime();
const MINUTE_MS = 60_000;

export interface AgentSpec {
  id?: string;
  description: string;
  agentType?: string;
  role: string;
  start: number | null;
  end: number | null;
  tokens: number;
  workItem: number | null;
}

export const HEADINGS: TimelineHeadings = {
  description: 'Sub-agent',
  role: 'Role',
  workItem: 'Work item',
  start: 'Start',
  duration: 'Duration',
  tokens: 'Tokens',
};

export const EXPLORE: AgentSpec = {
  description: 'Explore the runners API',
  role: 'explorer',
  start: 5,
  end: 11,
  tokens: 48_000,
  workItem: 7,
};

export const WRITE: AgentSpec = {
  description: 'Write the RunnerCard tests',
  role: 'builder',
  start: 12,
  end: 26,
  tokens: 96_000,
  workItem: 7,
};

export const REVIEW: AgentSpec = {
  description: 'Review the diff',
  role: 'reviewer',
  start: 30,
  end: 39,
  tokens: 61_000,
  workItem: 7,
};

export const CHECK: AgentSpec = {
  description: 'Check the runners page of the docs',
  role: 'explorer',
  start: 33,
  end: 36,
  tokens: 12_000,
  workItem: null,
};

export const FOUR: readonly AgentSpec[] = [EXPLORE, WRITE, REVIEW, CHECK];

export function minute(offset: number | null, base = START): string | null {
  return offset === null
    ? null
    : new Date(base + offset * MINUTE_MS).toISOString();
}

export function spanOf(
  first: number | null,
  last: number | null,
  base = START,
): TimelineSpan {
  return { firstAt: minute(first, base), lastAt: minute(last, base) };
}

export function formatMark(at: string, withDay: boolean): string {
  return withDay ? formatDateTime(at) : formatTime(at);
}

function workItemOf(number: number | null): TimelineSubAgent['workItem'] {
  if (number === null) return null;
  const text = `#${String(number)}`;
  return {
    node: createElement('a', { href: `/issues/${String(number)}` }, text),
    text,
  };
}

export function timelineAgents(
  specs: readonly AgentSpec[],
  base = START,
): TimelineSubAgent[] {
  const colors = roleColors(specs.map((spec) => spec.role));
  return specs.map((spec, index) => {
    const firstAt = minute(spec.start, base);
    const lastAt = minute(spec.end, base);
    return {
      id: spec.id ?? `agent-${String(index + 1)}`,
      description: spec.description,
      agentType: spec.agentType ?? 'general-purpose',
      role: spec.role,
      color: colors.get(spec.role) ?? '',
      firstAt,
      lastAt,
      start: formatDateTime(firstAt),
      duration: formatDuration(firstAt, lastAt),
      workItem: workItemOf(spec.workItem),
      tokens: {
        value: spec.tokens,
        text: formatTokens(spec.tokens),
        node: createElement(TokenAmount, {
          counts: countsOf(spec.tokens),
          costUsd: spec.tokens / 400_000,
        }),
      },
    };
  });
}

export function manyAgents(count: number): AgentSpec[] {
  const roles = ['explorer', 'builder', 'reviewer'];
  return Array.from({ length: count }, (_, index) => ({
    description: `Step ${String(index + 1)} of the build`,
    role: roles[index % roles.length] ?? 'builder',
    start: index * 3,
    end: index * 3 + 4 + (index % 4),
    tokens: 10_000 + index * 4_000,
    workItem: 7,
  }));
}
