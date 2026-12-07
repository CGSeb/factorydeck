import { type RefObject, useEffect, useRef, useState } from 'react';
import type {
  OptionsLoad,
  ProjectTracker,
  ProjectTrackerSources,
  TrackerLoad,
} from './project-tracker-api.ts';
import { optionsKey } from './project-tracker-view.ts';
import { noLongerThere } from './projects-view.ts';
import { useRefreshing } from './skills-api.ts';

export type SwitchState =
  | { state: 'open' }
  | { state: 'switching' }
  | { state: 'failed'; message: string };

export interface ProjectTrackerState {
  tracker: ProjectTracker | undefined;
  failure: string | undefined;
  options: OptionsLoad | undefined;
  switching: SwitchState | undefined;
  heading: RefObject<HTMLHeadingElement | null>;
  openSwitch: () => void;
  closeSwitch: () => void;
  confirmSwitch: () => Promise<void>;
}

interface Held {
  tracker: ProjectTracker;
  saved: boolean;
}

type Response = TrackerLoad & { refreshSeconds: number };

function failureOf(
  response: Response | undefined,
  name: string,
): string | undefined {
  if (response === undefined || response.status === 'ok') return undefined;
  return response.status === 'missing' ? noLongerThere(name) : response.message;
}

function useHeld(response: Response | undefined) {
  const [held, setHeld] = useState<Held>();
  useEffect(() => {
    if (response?.status === 'ok') {
      setHeld({ tracker: response.tracker, saved: false });
    } else if (response !== undefined) {
      setHeld((last) => last && { ...last, saved: false });
    }
  }, [response]);
  return [held, setHeld] as const;
}

function useOptions(
  id: number,
  tracker: ProjectTracker | undefined,
  { loadTrackerOptions }: Pick<ProjectTrackerSources, 'loadTrackerOptions'>,
): OptionsLoad | undefined {
  const key = tracker === undefined ? '' : optionsKey(id, tracker);
  const [options, setOptions] = useState<{
    key: string;
    result: OptionsLoad;
  }>();
  useEffect(() => {
    const connection = tracker?.connection;
    const team = tracker?.effectiveTeam;
    if (key === '' || connection == null || team == null) return undefined;
    let active = true;
    void loadTrackerOptions(id, connection.id, team).then((result) => {
      if (active) setOptions({ key, result });
    });
    return () => {
      active = false;
    };
  }, [key]);
  return options !== undefined && options.key === key && key !== ''
    ? options.result
    : undefined;
}

export function useProjectTracker(
  project: { id: number; name: string },
  sources: ProjectTrackerSources,
  refreshSeconds: number,
): ProjectTrackerState {
  const { id, name } = project;
  const heading = useRef<HTMLHeadingElement | null>(null);
  const response = useRefreshing<Response>(
    `tracker-${String(id)}-${String(refreshSeconds)}`,
    async () => ({ ...(await sources.loadProjectTracker(id)), refreshSeconds }),
    String(id),
  );
  const [held, setHeld] = useHeld(response);
  const [switching, setSwitching] = useState<SwitchState>();
  const [focusRequest, setFocusRequest] = useState(0);
  useEffect(() => {
    if (focusRequest > 0) heading.current?.focus();
  }, [focusRequest]);
  const fresh =
    held?.saved !== true && response?.status === 'ok'
      ? response.tracker
      : undefined;
  const tracker = fresh ?? held?.tracker;
  const failure = held?.saved === true ? undefined : failureOf(response, name);
  const options = useOptions(id, tracker, sources);
  return {
    tracker,
    failure,
    options,
    switching,
    heading,
    openSwitch: () => {
      setSwitching({ state: 'open' });
    },
    closeSwitch: () => {
      setSwitching(undefined);
    },
    confirmSwitch: async () => {
      setSwitching({ state: 'switching' });
      const outcome = await sources.switchToGitHost(id);
      if (outcome.status === 'saved') {
        setHeld({ tracker: outcome.tracker, saved: true });
        setSwitching(undefined);
        setFocusRequest((previous) => previous + 1);
        return;
      }
      setSwitching({
        state: 'failed',
        message:
          outcome.status === 'missing' ? noLongerThere(name) : outcome.message,
      });
    },
  };
}
