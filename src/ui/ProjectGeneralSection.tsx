import { type ReactElement, useId, useRef } from 'react';
import { Field } from './AddProjectDialog.tsx';
import { Answer } from './components/Answer.tsx';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import { Panel } from './components/Panel.tsx';
import { useReportChanged } from './leave-guard.ts';
import {
  SAVE,
  SAVED,
  SAVING,
  type SettingsForm,
  useSettingsForm,
} from './project-settings-form.ts';
import type { ListedProject, SaveProject } from './projects-api.ts';
import './invitations.css';
import './projects.css';

function SaveActions({ form }: { form: SettingsForm }): ReactElement {
  return (
    <>
      <Answer className="fd-setup-error" text={form.errors.form} />
      <div className="fd-project-settings-actions">
        <button
          type="submit"
          className="fd-control fd-dialog-button"
          data-primary="true"
          disabled={form.saving || !form.changed}
        >
          <ButtonLabel
            label={SAVE}
            waitingLabel={SAVING}
            waiting={form.saving}
          />
        </button>
        <Answer
          as="span"
          className="fd-project-settings-saved"
          role="status"
          text={form.saved ? SAVED : ''}
        />
      </div>
      <Answer
        className="fd-setup-error fd-project-settings-missing"
        text={form.errors.missing}
      />
    </>
  );
}

export function ProjectGeneralSection({
  project,
  saveProject,
  onSaved,
  onChanged,
}: {
  project: ListedProject;
  saveProject: SaveProject;
  onSaved: (project: ListedProject) => void;
  onChanged?: ((changed: boolean) => void) | undefined;
}): ReactElement {
  const id = useId();
  const name = useRef<HTMLInputElement | null>(null);
  const remote = useRef<HTMLInputElement | null>(null);
  const form = useSettingsForm(project, saveProject, onSaved, { name, remote });
  useReportChanged(form.changed, onChanged);
  return (
    <Panel heading="General">
      <form
        className="fd-project-settings-form"
        noValidate
        aria-busy={form.saving}
        onSubmit={(event) => void form.submit(event)}
      >
        <Field
          id={id}
          field="name"
          label="Name"
          value={form.values.name}
          error={form.errors.name}
          input={(element) => {
            name.current = element;
          }}
          onChange={(value) => {
            form.change('name', value);
          }}
        />
        <Field
          id={id}
          field="remote"
          label="Git remote"
          value={form.values.remote}
          error={form.errors.remote}
          input={(element) => {
            remote.current = element;
          }}
          onChange={(value) => {
            form.change('remote', value);
          }}
        />
        <SaveActions form={form} />
      </form>
    </Panel>
  );
}
