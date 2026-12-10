import { minuteTime } from './rate-limits.ts';

export const RESUME_AFTER_MS = 30_000;
export const LONGEST_PAUSE_MS = 8 * 24 * 60 * 60 * 1000;
export const CHECK_CLOCK_MS = 60_000;
export const RESUMED_NOTICE = 'Resumed after the usage limit reset';
export const RESUME_PROMPT =
  'The usage limit that stopped you has reset. Continue the task where you left off. Subagents and background commands that were running when you stopped did not finish: check what they left and start them again if needed.';

export interface ProcessEnd {
  failed: boolean;
  canResume: boolean;
  limitResetsAt: number | null | undefined;
  sessionId: string | null;
  endedAt: number;
  waitedFor: number | undefined;
}

export interface Pause {
  resetsAt: number;
  resumeAt: number;
  sessionId: string;
}

export function pauseOf(end: ProcessEnd): Pause | undefined {
  const { limitResetsAt: resetsAt, sessionId, waitedFor } = end;
  if (!end.failed || !end.canResume) return undefined;
  if (resetsAt === null || resetsAt === undefined || sessionId === null) {
    return undefined;
  }
  if (resetsAt - end.endedAt > LONGEST_PAUSE_MS) return undefined;
  if (waitedFor !== undefined && resetsAt <= waitedFor) return undefined;
  return { resetsAt, resumeAt: resetsAt + RESUME_AFTER_MS, sessionId };
}

export function pausedText(resumeAt: number): string {
  return `paused until ${minuteTime(resumeAt)}`;
}

export function pausedNotice(resumeAt: number): string {
  return `Paused until ${minuteTime(resumeAt)}`;
}
