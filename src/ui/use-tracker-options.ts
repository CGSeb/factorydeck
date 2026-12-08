import { useEffect, useRef, useState } from 'react';
import type {
  LinearOptions,
  LoadTrackerOptions,
  OptionsLoad,
} from './project-tracker-api.ts';

export type OptionsState =
  | { status: 'loading' }
  | { status: 'ok'; options: LinearOptions }
  | { status: 'failed'; message: string };

export interface TrackerOptions {
  state: OptionsState;
  last: LinearOptions | undefined;
}

export interface OptionsRequest {
  project: number;
  connection: number;
  team: string;
}

function linearOf(load: Extract<OptionsLoad, { status: 'ok' }>): LinearOptions {
  const { teams, projects, labels, states } = load;
  return { teams, projects, labels, states };
}

export function useTrackerOptions(
  request: OptionsRequest,
  load: LoadTrackerOptions,
  onLoaded: (key: string, options: LinearOptions) => void,
): TrackerOptions & { key: string } {
  const { project, connection, team } = request;
  const key = JSON.stringify([connection, team]);
  const [answer, setAnswer] = useState<{ key: string; state: OptionsState }>();
  const [last, setLast] = useState<LinearOptions>();
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;
  useEffect(() => {
    let active = true;
    void load(project, connection, team).then((result) => {
      if (!active) return;
      if (result.status === 'ok') {
        const options = linearOf(result);
        setLast(options);
        setAnswer({ key, state: { status: 'ok', options } });
        loaded.current(key, options);
        return;
      }
      setAnswer({ key, state: result });
    });
    return () => {
      active = false;
    };
  }, [key]);
  const state: OptionsState =
    answer?.key === key ? answer.state : { status: 'loading' };
  return { key, state, last };
}
