import { useCallback, useEffect, useRef, useState } from 'react';
import type { IssueJob } from '../runners/job-types.ts';
import type { BuildIssue, BuildKey, BuildOutcome } from './build-api.ts';

export type BuildView =
  | { state: 'queuing' }
  | { state: 'queued'; job: IssueJob }
  | { state: 'refused'; message: string; jobId?: number | undefined };

type Entry =
  | { state: 'queuing' }
  | ({ state: 'queued'; job: IssueJob } & { until: number })
  | ({ state: 'refused'; message: string; jobId?: number | undefined } & {
      until: number;
    });

export interface Builds {
  can: boolean;
  viewOf: (key: BuildKey) => BuildView | undefined;
  start: (
    key: BuildKey,
    onAnswer: (outcome: BuildOutcome) => void,
  ) => Promise<void>;
}

export const NO_BUILDS: Builds = {
  can: false,
  viewOf: () => undefined,
  start: () => Promise.resolve(),
};

function keyOf({ project, number }: BuildKey): string {
  return `${String(number)} ${project}`;
}

function useGeneration(data: unknown): number {
  const [seen, setSeen] = useState({ data, generation: 0 });
  if (seen.data === data) return seen.generation;
  const generation = seen.generation + 1;
  setSeen({ data, generation });
  return generation;
}

export function useBuilds(
  build: BuildIssue | undefined,
  data: unknown,
  reload: () => void,
): Builds {
  const generation = useGeneration(data);
  const current = useRef(generation);
  useEffect(() => {
    current.current = generation;
  }, [generation]);
  const [entries, setEntries] = useState<ReadonlyMap<string, Entry>>(
    () => new Map(),
  );
  const start = useCallback(
    async (key: BuildKey, onAnswer: (outcome: BuildOutcome) => void) => {
      if (build === undefined) return;
      const id = keyOf(key);
      setEntries((previous) => new Map(previous).set(id, { state: 'queuing' }));
      const outcome = await build(key);
      onAnswer(outcome);
      const answered = current.current;
      setEntries((previous) =>
        new Map(previous).set(
          id,
          outcome.status === 'queued'
            ? { state: 'queued', job: outcome.job, until: answered }
            : {
                state: 'refused',
                message: outcome.message,
                jobId: outcome.jobId,
                until: answered + 1,
              },
        ),
      );
      reload();
    },
    [build, reload],
  );
  return {
    can: build !== undefined,
    viewOf: (key) => {
      const entry = entries.get(keyOf(key));
      if (entry === undefined) return undefined;
      if (entry.state === 'queuing') return entry;
      if (generation > entry.until) return undefined;
      const { until: _until, ...view } = entry;
      return view;
    },
    start,
  };
}

export function useReload(): [number, () => void] {
  const [version, setVersion] = useState(0);
  return [
    version,
    useCallback(() => {
      setVersion((previous) => previous + 1);
    }, []),
  ];
}
