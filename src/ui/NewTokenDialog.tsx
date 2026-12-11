import { type ReactElement, useId, useLayoutEffect, useRef } from 'react';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import { DialogShell } from './components/DialogShell.tsx';
import { FORM_STOPS, useDialogFocus } from './components/dialog-focus.ts';
import type { WriteClipboard } from './frictions-api.ts';
import { errorProps } from './invite-dialog-state.ts';
import { ProjectsField } from './ProjectsChoice.tsx';
import {
  type ProjectsChoice,
  type ProjectsMode,
  useProjectsChoice,
} from './projects-choice-state.ts';
import type { LoadTeamProjects } from './runner-projects-api.ts';
import type { CreateRunnerToken } from './runner-tokens-api.ts';
import {
  CANCEL,
  CREATE,
  CREATING,
  NEW_TOKEN_TITLE,
} from './runner-tokens-view.ts';
import { TokenShown } from './NewTokenShown.tsx';
import { type NewTokenForm, useNewToken } from './runner-tokens-state.ts';
import { Answer } from './components/Answer.tsx';
import './components/controls.css';
import './components/layout.css';
import './setup-page.css';
import './invitations.css';
import './cli-connections.css';
import './runners.css';

export interface NewTokenDialogProps {
  create: CreateRunnerToken;
  loadProjects: LoadTeamProjects;
  onCreated: () => void;
  onClose: () => void;
  origin: string;
  copy: WriteClipboard;
}

const NEW_MODES: readonly ProjectsMode[] = ['all', 'selected'];

function ignore(): void {
  return undefined;
}

function NameField({
  form,
  field,
}: {
  form: NewTokenForm;
  field: (element: HTMLInputElement | null) => void;
}): ReactElement {
  const id = useId();
  return (
    <>
      <div className="fd-setup-field">
        <label htmlFor={`${id}-name`}>Name</label>
        <input
          ref={field}
          id={`${id}-name`}
          name="name"
          type="text"
          autoComplete="off"
          value={form.name}
          {...errorProps(`${id}-name`, form.error)}
          onChange={(event) => {
            form.change(event.currentTarget.value);
          }}
        />
        <p id={`${id}-name-error`} className="fd-setup-error" role="alert">
          {form.error}
        </p>
      </div>
    </>
  );
}

function NameForm({
  form,
  titleId,
  field,
  choice,
  onClose,
}: {
  form: NewTokenForm;
  titleId: string;
  field: (element: HTMLInputElement | null) => void;
  choice: ProjectsChoice;
  onClose: () => void;
}): ReactElement {
  return (
    <form
      noValidate
      aria-busy={form.sending}
      onSubmit={(event) => void form.submit(event)}
    >
      <h2 id={titleId} className="fd-dialog-title">
        {NEW_TOKEN_TITLE}
      </h2>
      <div className="fd-invite-fields">
        <NameField form={form} field={field} />
        <ProjectsField
          choice={choice}
          modes={NEW_MODES}
          sending={form.sending}
          triggerRef={choice.trigger}
        />
      </div>
      <div className="fd-dialog-actions">
        <button
          type="button"
          className="fd-control fd-dialog-button"
          disabled={form.sending}
          onClick={onClose}
        >
          {CANCEL}
        </button>
        <button
          type="submit"
          className="fd-control fd-dialog-button"
          data-primary="true"
          disabled={form.sending || choice.blocked}
        >
          <ButtonLabel
            label={CREATE}
            waitingLabel={CREATING}
            waiting={form.sending}
          />
        </button>
      </div>
      <Answer
        className="fd-setup-error fd-runner-token-form-error"
        text={form.formError}
      />
    </form>
  );
}

function useOpenerFocus(): void {
  useLayoutEffect(() => {
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : undefined;
    return () => {
      if (opener?.isConnected === true) opener.focus();
    };
  }, []);
}

export function NewTokenDialog({
  create,
  loadProjects,
  onCreated,
  onClose,
  origin,
  copy,
}: NewTokenDialogProps): ReactElement {
  const titleId = useId();
  const textId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement | null>(null);
  const choice = useProjectsChoice(loadProjects, { mode: 'all', ids: [] });
  const form = useNewToken(create, onCreated, field, choice);
  const closable = !form.sending && form.created === undefined;
  const cancel = closable ? onClose : ignore;
  useOpenerFocus();
  const first = useDialogFocus<HTMLElement>(cancel, dialog, false, FORM_STOPS);
  const setField = (element: HTMLInputElement | null): void => {
    field.current = element;
    first.current = element;
  };
  return (
    <DialogShell
      panel={dialog}
      labelledBy={titleId}
      describedBy={form.created === undefined ? undefined : textId}
      onBackdrop={cancel}
    >
      {form.created === undefined ? (
        <NameForm
          form={form}
          titleId={titleId}
          field={setField}
          choice={choice}
          onClose={onClose}
        />
      ) : (
        <TokenShown
          created={form.created}
          titleId={titleId}
          textId={textId}
          origin={origin}
          copy={copy}
          onClose={onClose}
        />
      )}
    </DialogShell>
  );
}
