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
  showSaved: (tracker: ProjectTracker) => void;
  openSwitch: () => void;
  closeSwitch: () => void;
  confirmSwitch: () => Promise<void>;
}

interface Held {
  tracker: ProjectTracker;
  saved: boolean;
  since: number;
}

type Response = TrackerLoad & { refreshSeconds: number; started: number };

function staleFor(held: Held | undefined, response: Response): boolean {
  return held?.saved === true && response.started < held.since;
}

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
    if (response === undefined) return;
    setHeld((last) => {
      if (staleFor(last, response)) return last;
      if (response.status === 'ok') {
        return { tracker: response.tracker, saved: false, since: 0 };
      }
      return last && { ...last, saved: false };
    });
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

function useTrackerResponse(
  id: number,
  { loadProjectTracker }: Pick<ProjectTrackerSources, 'loadProjectTracker'>,
  refreshSeconds: number,
) {
  const saves = useRef(0);
  const response = useRefreshing<Response>(
    `tracker-${String(id)}-${String(refreshSeconds)}`,
    async () => {
      const started = saves.current;
      const load = await loadProjectTracker(id);
      return { ...load, refreshSeconds, started };
    },
    String(id),
  );
  return { saves, response };
}

function failedSwitch(
  outcome: Exclude<
    Awaited<ReturnType<ProjectTrackerSources['switchToGitHost']>>,
    { status: 'saved' }
  >,
  name: string,
): SwitchState {
  return {
    state: 'failed',
    message:
      outcome.status === 'missing' ? noLongerThere(name) : outcome.message,
  };
}

export function useProjectTracker(
  project: { id: number; name: string },
  sources: ProjectTrackerSources,
  refreshSeconds: number,
  onTrackerSaved?: () => void,
): ProjectTrackerState {
  const { id, name } = project;
  const heading = useRef<HTMLHeadingElement | null>(null);
  const { saves, response } = useTrackerResponse(id, sources, refreshSeconds);
  const [held, setHeld] = useHeld(response);
  const [switching, setSwitching] = useState<SwitchState>();
  const inFlight = useRef(false);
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
  const showSaved = (saved: ProjectTracker) => {
    saves.current += 1;
    setHeld({ tracker: saved, saved: true, since: saves.current });
    onTrackerSaved?.();
  };
  return {
    tracker,
    failure,
    options,
    switching,
    heading,
    showSaved,
    openSwitch: () => {
      setSwitching({ state: inFlight.current ? 'switching' : 'open' });
    },
    closeSwitch: () => {
      setSwitching(undefined);
    },
    confirmSwitch: async () => {
      if (inFlight.current) return;
      inFlight.current = true;
      setSwitching({ state: 'switching' });
      const outcome = await sources.switchToGitHost(id);
      inFlight.current = false;
      if (outcome.status === 'saved') {
        showSaved(outcome.tracker);
        setSwitching(undefined);
        setFocusRequest((previous) => previous + 1);
        return;
      }
      const failed = failedSwitch(outcome, name);
      setSwitching((current) => (current === undefined ? undefined : failed));
    },
  };
}
