import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { TrackerKind } from '../trackers/connection-types.ts';
import type {
  LinearOptions,
  LoadTrackerOptions,
  ProjectTracker,
} from './project-tracker-api.ts';
import type {
  MissingKey,
  SaveProjectTracker,
  TrackerFormField,
} from './project-tracker-save.ts';
import { noLongerThere } from './projects-view.ts';
import { trackerBody } from './tracker-form-checks.ts';
import {
  type TrackerFormValues,
  connectionReset,
  effectiveTeam,
  formKind,
  fromFactory,
  keptLabel,
  startValues,
} from './tracker-form-view.ts';
import type { TrackerConnection } from './trackers-api.ts';
import {
  type TrackerOptions,
  useTrackerOptions,
} from './use-tracker-options.ts';

export type FieldRefs = Record<
  Exclude<TrackerFormField, 'token'>,
  RefObject<HTMLButtonElement | null>
> & { token: RefObject<HTMLInputElement | null> };

export interface SaveError {
  field: TrackerFormField | undefined;
  message: string;
  missing: readonly MissingKey[];
}

export interface TrackerFormInput {
  project: { id: number; name: string };
  tracker: ProjectTracker;
  connections: readonly TrackerConnection[];
  loadTrackerOptions: LoadTrackerOptions;
  saveProjectTracker: SaveProjectTracker;
  onSaved: (tracker: ProjectTracker) => void;
}

export interface TrackerFormState {
  values: TrackerFormValues;
  initial: TrackerFormValues;
  team: string;
  kind: TrackerKind;
  options: TrackerOptions;
  saving: boolean;
  error: SaveError | undefined;
  fields: FieldRefs;
  change: (next: Partial<TrackerFormValues>) => void;
  changeConnection: (connection: number) => void;
  changeTeam: (team: string) => void;
  save: () => Promise<void>;
}

type Settle = { key: string; kind: 'factory' | 'label' } | undefined;

function useFieldRefs(): FieldRefs {
  return {
    connection: useRef<HTMLButtonElement>(null),
    team: useRef<HTMLButtonElement>(null),
    project: useRef<HTMLButtonElement>(null),
    label: useRef<HTMLButtonElement>(null),
    token: useRef<HTMLInputElement>(null),
  };
}

function useSettledValues(input: TrackerFormInput) {
  const { tracker, connections } = input;
  const [initial, setInitial] = useState(() =>
    startValues(tracker, connections),
  );
  const [values, setValues] = useState(initial);
  const settle = useRef<Settle>(
    tracker.connection === null ? { key: '', kind: 'factory' } : undefined,
  );
  const onLoaded = useCallback(
    (key: string, options: LinearOptions) => {
      const pending = settle.current;
      if (
        pending === undefined ||
        (pending.key !== '' && pending.key !== key)
      ) {
        return;
      }
      settle.current = undefined;
      if (pending.kind === 'label') {
        setValues((last) => ({
          ...last,
          label: keptLabel(last.label, options),
        }));
        return;
      }
      const found = fromFactory(tracker.factory, options);
      setInitial((last) => ({ ...last, ...found }));
      setValues((last) => ({ ...last, ...found }));
    },
    [tracker.factory],
  );
  return { initial, values, setValues, settle, onLoaded };
}

function failureOf(
  outcome: Exclude<
    Awaited<ReturnType<SaveProjectTracker>>,
    { status: 'saved' }
  >,
  name: string,
): SaveError {
  if (outcome.status === 'missing') {
    return { field: undefined, message: noLongerThere(name), missing: [] };
  }
  if (outcome.status === 'invalid') {
    return { field: outcome.field, message: outcome.message, missing: [] };
  }
  return {
    field: undefined,
    message: outcome.message,
    missing: outcome.missing,
  };
}

export function useTrackerForm(input: TrackerFormInput): TrackerFormState {
  const { project, connections } = input;
  const { initial, values, setValues, settle, onLoaded } =
    useSettledValues(input);
  const team = effectiveTeam(values, connections);
  const kind = formKind(values, connections, input.tracker);
  const request = { project: project.id, connection: values.connection, team };
  const options = useTrackerOptions(
    request,
    input.loadTrackerOptions,
    onLoaded,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<SaveError>();
  const fields = useFieldRefs();
  useEffect(() => {
    if (error?.field !== undefined) fields[error.field].current?.focus();
  }, [error]);
  const change = (next: Partial<TrackerFormValues>) => {
    setError(undefined);
    setValues((last) => ({ ...last, ...next }));
  };
  return {
    values,
    initial,
    team,
    kind,
    options,
    saving,
    error,
    fields,
    change,
    changeConnection: (connection) => {
      settle.current = undefined;
      change(connectionReset(connection, connections, input.tracker));
    },
    changeTeam: (next) => {
      const scope = effectiveTeam({ ...values, team: next }, connections);
      settle.current = {
        key: JSON.stringify([values.connection, scope]),
        kind: 'label',
      };
      change({ team: next, project: '' });
    },
    save: async () => {
      setSaving(true);
      setError(undefined);
      const outcome = await input.saveProjectTracker(
        project.id,
        trackerBody(values, kind),
      );
      setSaving(false);
      if (outcome.status === 'saved') {
        input.onSaved(outcome.tracker);
        return;
      }
      setError(failureOf(outcome, project.name));
    },
  };
}
