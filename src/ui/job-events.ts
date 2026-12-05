import { useEffect, useState } from 'react';
import type { LoadRunEvents, RunEventItem } from './job-api.ts';
import { EVENTS_PAGE, EVENTS_POLL_MS, keepLast } from './job-view.ts';

export interface RunOutput {
  lines: RunEventItem[];
  dropped: number;
  total: number;
  loaded: boolean;
}

const EMPTY: RunOutput = { lines: [], dropped: 0, total: 0, loaded: false };

export function useRunEvents(
  load: LoadRunEvents,
  jobId: number,
  runId: number | undefined,
  pollMs: number = EVENTS_POLL_MS,
): RunOutput {
  const key = `${String(jobId)}:${String(runId)}`;
  const [output, setOutput] = useState<{ key: string; output: RunOutput }>();

  useEffect(() => {
    if (runId === undefined) return undefined;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cursor = 0;
    let shown: RunOutput = EMPTY;
    async function step(): Promise<void> {
      const page = await load(jobId, runId ?? 0, cursor);
      if (!active) return;
      if (page !== undefined) {
        cursor = page.cursor;
        const kept = keepLast(shown.lines, page.events);
        shown = {
          lines: kept.lines,
          dropped: shown.dropped + kept.dropped,
          total: shown.total + page.events.length,
          loaded: true,
        };
        setOutput({ key, output: shown });
        if (page.events.length >= EVENTS_PAGE) {
          void step();
          return;
        }
        if (page.ended) return;
      }
      timer = setTimeout(() => void step(), pollMs);
    }
    void step();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [load, jobId, runId, key, pollMs]);

  return output?.key === key ? output.output : EMPTY;
}
