import { type ReactElement, type RefObject, useState } from 'react';
import { ProjectsDialog } from './ProjectsDialog.tsx';
import type { ProjectsMode } from './projects-choice-state.ts';
import type {
  ChosenProjects,
  LoadTeamProjects,
  SaveProjects,
} from './runner-projects-api.ts';
import type { RunnerTokensSources } from './RunnerTokensSection.tsx';
import type { RunnerItem } from './runners-api.ts';
import {
  type Editing,
  useEditing,
  useRowButtonFocus,
} from './runners-state.ts';

const CONNECTION_MODES: readonly ProjectsMode[] = ['all', 'selected'];
const TOKEN_RUNNER_MODES: readonly ProjectsMode[] = ['same', 'all', 'selected'];

function initialOf(runner: RunnerItem): {
  mode: ProjectsMode;
  ids: number[];
} {
  const own = runner.ownProjects;
  if (own === null) {
    return { mode: runner.runnerToken === null ? 'all' : 'same', ids: [] };
  }
  if (own === 'all') return { mode: 'all', ids: [] };
  return { mode: 'selected', ids: own.map(({ id }) => id) };
}

export function RunnerProjectsDialog({
  runner,
  load,
  save,
  onSaved,
  onGone,
  onClose,
}: {
  runner: RunnerItem;
  load: LoadTeamProjects;
  save: SaveProjects;
  onSaved: () => void;
  onGone: () => void;
  onClose: () => void;
}): ReactElement {
  const ownToken = runner.runnerToken !== null;
  return (
    <ProjectsDialog
      name={runner.name}
      modes={ownToken ? TOKEN_RUNNER_MODES : CONNECTION_MODES}
      initial={initialOf(runner)}
      load={load}
      save={(projects: ChosenProjects) =>
        save(
          runner.id,
          projects === 'same' || (!ownToken && projects === 'all')
            ? null
            : projects,
        )
      }
      onSaved={onSaved}
      onGone={onGone}
      onClose={onClose}
    />
  );
}

export interface RunnerProjectsEdit {
  editing: Editing<RunnerItem> | undefined;
  edit: (item: RunnerItem, index: number, opener: HTMLElement) => void;
  close: () => void;
  tokensVersion: number;
  saved: () => void;
  gone: () => void;
}

export function useRunnerProjectsEdit(
  page: RefObject<HTMLElement | null>,
  table: RefObject<HTMLElement | null>,
  reload: () => void,
): RunnerProjectsEdit {
  const [tokensVersion, setTokensVersion] = useState(0);
  const { editing, edit, close } = useEditing<RunnerItem>(
    useRowButtonFocus(page, table),
  );
  const gone = (): void => {
    reload();
    setTokensVersion((previous) => previous + 1);
  };
  const saved = (): void => {
    gone();
    close();
  };
  return { editing, edit, close, tokensVersion, saved, gone };
}

export function RunnerProjectsEditor({
  edit,
  sources,
}: {
  edit: RunnerProjectsEdit;
  sources:
    | Pick<RunnerTokensSources, 'loadProjects' | 'saveRunnerProjects'>
    | undefined;
}): ReactElement | null {
  if (edit.editing === undefined || sources === undefined) return null;
  return (
    <RunnerProjectsDialog
      runner={edit.editing.item}
      load={sources.loadProjects}
      save={sources.saveRunnerProjects}
      onSaved={edit.saved}
      onGone={edit.gone}
      onClose={edit.close}
    />
  );
}
