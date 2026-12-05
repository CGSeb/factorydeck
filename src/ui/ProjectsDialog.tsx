import { type ReactElement, useId, useRef } from 'react';
import { FORM_STOPS, useDialogFocus } from './components/dialog-focus.ts';
import { ProjectsField } from './ProjectsChoice.tsx';
import {
  type InitialChoice,
  type ProjectsChoice,
  type ProjectsMode,
  useProjectsChoice,
} from './projects-choice-state.ts';
import { type ProjectsSave, useProjectsSave } from './projects-save-state.ts';
import { SAVE, SAVING, projectsTitle } from './runner-projects-view.ts';
import type {
  ChosenProjects,
  LoadTeamProjects,
  SaveProjectsOutcome,
} from './runner-projects-api.ts';
import { CANCEL } from './runner-tokens-view.ts';
import './components/controls.css';
import './components/layout.css';
import './setup-page.css';
import './invitations.css';
import './runners.css';

export interface ProjectsDialogProps {
  name: string;
  modes: readonly ProjectsMode[];
  initial: InitialChoice;
  load: LoadTeamProjects;
  save: (projects: ChosenProjects) => Promise<SaveProjectsOutcome>;
  onSaved: () => void;
  onGone: () => void;
  onClose: () => void;
}

function ignore(): void {
  return undefined;
}

function ProjectsForm({
  titleId,
  name,
  modes,
  choice,
  saving,
  trigger,
  onClose,
}: {
  titleId: string;
  name: string;
  modes: readonly ProjectsMode[];
  choice: ProjectsChoice;
  saving: ProjectsSave;
  trigger: (element: HTMLButtonElement | null) => void;
  onClose: () => void;
}): ReactElement {
  const { sending, formError, submit } = saving;
  return (
    <form
      noValidate
      aria-busy={sending}
      onSubmit={(event) => void submit(event)}
    >
      <h2 id={titleId} className="fd-dialog-title">
        {projectsTitle(name)}
      </h2>
      <div className="fd-invite-fields">
        <ProjectsField
          choice={choice}
          triggerRef={trigger}
          modes={modes}
          sending={sending}
        />
      </div>
      <div className="fd-dialog-actions">
        <button
          type="button"
          className="fd-control fd-dialog-button"
          disabled={sending}
          onClick={onClose}
        >
          {CANCEL}
        </button>
        <button
          type="submit"
          className="fd-control fd-dialog-button"
          data-primary="true"
          disabled={sending || choice.blocked}
        >
          {sending ? SAVING : SAVE}
        </button>
      </div>
      <p className="fd-setup-error fd-projects-edit-error" role="alert">
        {formError}
      </p>
    </form>
  );
}

export function ProjectsDialog({
  name,
  modes,
  initial,
  load,
  save,
  onSaved,
  onGone,
  onClose,
}: ProjectsDialogProps): ReactElement {
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const choice = useProjectsChoice(load, initial);
  const { sending, formError, submit } = useProjectsSave(choice, save, {
    onSaved,
    onGone,
  });
  const cancel = sending ? ignore : onClose;
  const first = useDialogFocus<HTMLElement>(cancel, dialog, false, FORM_STOPS);
  const setTrigger = (element: HTMLButtonElement | null): void => {
    choice.trigger.current = element;
    first.current = element;
  };

  return (
    <div
      className="fd-dialog-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) cancel();
      }}
    >
      <div
        ref={dialog}
        className="fd-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <ProjectsForm
          titleId={titleId}
          name={name}
          modes={modes}
          choice={choice}
          saving={{ sending, formError, submit }}
          trigger={setTrigger}
          onClose={onClose}
        />
      </div>
    </div>
  );
}
