import { type ReactElement, type Ref, useId } from 'react';
import { Select, type SelectOption } from './components/Select.tsx';
import type { ProjectsChoice, ProjectsMode } from './projects-choice-state.ts';
import {
  LOADING_PROJECTS,
  MODE_LABELS,
  NO_TEAM_PROJECT,
  PROJECTS_LABEL,
  PROJECTS_NOT_LOADED,
} from './runner-projects-view.ts';
import './components/controls.css';
import './setup-page.css';
import './runners.css';

function noteOf(choice: ProjectsChoice): string {
  const { list, mode } = choice;
  if (list.status === 'ok' && list.projects.length === 0) {
    return NO_TEAM_PROJECT;
  }
  if (mode !== 'selected') return '';
  if (list.status === 'loading') return LOADING_PROJECTS;
  if (list.status === 'failed') return PROJECTS_NOT_LOADED;
  return '';
}

function ProjectChecks({
  choice,
  id,
  disabled,
}: {
  choice: ProjectsChoice;
  id: string;
  disabled: boolean;
}): ReactElement | null {
  const { list, mode, checked, toggle } = choice;
  if (mode !== 'selected' || list.status !== 'ok') return null;
  return (
    <div
      className="fd-projects-checks"
      role="group"
      aria-labelledby={`${id}-label`}
    >
      {list.projects.map((project) => (
        <div key={project.id} className="fd-projects-check">
          <input
            id={`${id}-project-${String(project.id)}`}
            type="checkbox"
            checked={checked.has(project.id)}
            disabled={disabled}
            aria-describedby={`${id}-project-${String(project.id)}-remote`}
            onChange={() => {
              toggle(project.id);
            }}
          />
          <label htmlFor={`${id}-project-${String(project.id)}`}>
            {project.name}
          </label>
          <span
            id={`${id}-project-${String(project.id)}-remote`}
            className="fd-setup-hint"
          >
            {project.remote}
          </span>
        </div>
      ))}
    </div>
  );
}

export function ProjectsField({
  choice,
  modes,
  sending,
  triggerRef,
}: {
  choice: ProjectsChoice;
  modes: readonly ProjectsMode[];
  sending: boolean;
  triggerRef: Ref<HTMLButtonElement>;
}): ReactElement {
  const id = useId();
  const { list, error } = choice;
  const empty = list.status === 'ok' && list.projects.length === 0;
  const options: SelectOption<ProjectsMode>[] = modes.map((mode) => ({
    value: mode,
    label: MODE_LABELS[mode],
    disabled: mode === 'selected' && empty,
  }));
  return (
    <div className="fd-setup-field fd-projects-field">
      <label id={`${id}-label`} htmlFor={`${id}-mode`}>
        {PROJECTS_LABEL}
      </label>
      <Select
        id={`${id}-mode`}
        size="field"
        value={choice.mode}
        options={options}
        disabled={sending}
        invalid={error === undefined ? undefined : true}
        describedBy={`${id}-note ${id}-error`}
        triggerRef={triggerRef}
        onChange={choice.change}
      />
      <ProjectChecks choice={choice} id={id} disabled={sending} />
      <p id={`${id}-note`} className="fd-setup-hint fd-projects-note">
        {noteOf(choice)}
      </p>
      <p id={`${id}-error`} className="fd-setup-error" role="alert">
        {error}
      </p>
    </div>
  );
}
