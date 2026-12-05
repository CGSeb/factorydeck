import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { PROJECTS_EMPTY_ERROR } from '../runners/projects.ts';
import type {
  ChosenProjects,
  LoadTeamProjects,
  ProjectOption,
  ProjectsLoad,
} from './runner-projects-api.ts';

export type ProjectsMode = 'same' | 'all' | 'selected';

export interface InitialChoice {
  mode: ProjectsMode;
  ids: readonly number[];
}

export type ProjectsListState =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ok'; projects: readonly ProjectOption[] };

export interface ProjectsChoice {
  mode: ProjectsMode;
  change: (mode: ProjectsMode) => void;
  list: ProjectsListState;
  checked: ReadonlySet<number>;
  toggle: (id: number) => void;
  error: string | undefined;
  setError: (message: string | undefined) => void;
  trigger: RefObject<HTMLButtonElement | null>;
  blocked: boolean;
  value: () => ChosenProjects | undefined;
  refuseEmpty: () => boolean;
}

function applyLoad(
  result: ProjectsLoad,
  setChecked: (
    update: (previous: ReadonlySet<number>) => ReadonlySet<number>,
  ) => void,
  setList: (list: ProjectsListState) => void,
): void {
  if (result.status === 'failed') {
    setList({ status: 'failed' });
    return;
  }
  const known = new Set(result.projects.map(({ id }) => id));
  setChecked(
    (previous) => new Set([...previous].filter((id) => known.has(id))),
  );
  setList({ status: 'ok', projects: result.projects });
}

function useProjectsList(
  load: LoadTeamProjects,
  setChecked: (
    update: (previous: ReadonlySet<number>) => ReadonlySet<number>,
  ) => void,
): ProjectsListState {
  const [list, setList] = useState<ProjectsListState>({ status: 'loading' });
  const loadOnce = useRef(load);
  useEffect(() => {
    let current = true;
    void loadOnce.current().then((result) => {
      if (current) applyLoad(result, setChecked, setList);
    });
    return () => {
      current = false;
    };
  }, [setChecked]);
  return list;
}

export function useProjectsChoice(
  load: LoadTeamProjects,
  initial: InitialChoice,
): ProjectsChoice {
  const [mode, setMode] = useState(initial.mode);
  const [checked, setChecked] = useState<ReadonlySet<number>>(
    () => new Set(initial.ids),
  );
  const list = useProjectsList(load, setChecked);
  const [error, setError] = useState<string>();
  const trigger = useRef<HTMLButtonElement | null>(null);
  const change = useCallback((next: ProjectsMode) => {
    setMode(next);
    setError(undefined);
  }, []);
  const toggle = useCallback((id: number) => {
    setError(undefined);
    setChecked((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);
  const blocked =
    mode === 'selected' && (list.status !== 'ok' || list.projects.length === 0);
  const value = (): ChosenProjects | undefined => {
    if (mode !== 'selected') return mode;
    return checked.size === 0 ? undefined : [...checked].sort((a, b) => a - b);
  };
  const refuseEmpty = (): boolean => {
    if (mode !== 'selected' || checked.size > 0) return false;
    setError(PROJECTS_EMPTY_ERROR);
    return true;
  };
  return {
    mode,
    change,
    list,
    checked,
    toggle,
    error,
    setError,
    trigger,
    blocked,
    value,
    refuseEmpty,
  };
}
