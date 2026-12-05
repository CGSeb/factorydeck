import type { ReactElement } from 'react';
import { ProjectsDialog } from './ProjectsDialog.tsx';
import type { ProjectsMode } from './projects-choice-state.ts';
import type {
  ChosenProjects,
  LoadTeamProjects,
  SaveProjects,
} from './runner-projects-api.ts';
import type { RunnerTokenItem } from './runner-tokens-api.ts';

const TOKEN_MODES: readonly ProjectsMode[] = ['all', 'selected'];

function initialOf(token: RunnerTokenItem): {
  mode: ProjectsMode;
  ids: number[];
} {
  return token.projects === 'all'
    ? { mode: 'all', ids: [] }
    : { mode: 'selected', ids: token.projects.map(({ id }) => id) };
}

export function TokenProjectsDialog({
  token,
  load,
  save,
  onSaved,
  onGone,
  onClose,
}: {
  token: RunnerTokenItem;
  load: LoadTeamProjects;
  save: SaveProjects;
  onSaved: () => void;
  onGone: () => void;
  onClose: () => void;
}): ReactElement {
  return (
    <ProjectsDialog
      name={token.name}
      modes={TOKEN_MODES}
      initial={initialOf(token)}
      load={load}
      save={(projects: ChosenProjects) =>
        save(token.id, projects === 'same' ? 'all' : projects)
      }
      onSaved={onSaved}
      onGone={onGone}
      onClose={onClose}
    />
  );
}
