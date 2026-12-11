import { type ReactElement, useEffect, useId, useState } from 'react';
import { Dialog } from './components/Dialog.tsx';
import { useReportChanged } from './leave-guard.ts';
import { type FormChecks, trackerFormChecks } from './tracker-form-checks.ts';
import type { ProjectTracker } from './project-tracker-api.ts';
import type { TrackerKind } from '../trackers/connection-types.ts';
import {
  CONFIRM_TITLE,
  SAVE,
  SAVE_AND_READ,
  checkingLabel,
  confirmText,
  differs,
  projectName,
} from './tracker-form-view.ts';
import { KeyFields, TrackerSelects } from './TrackerFormFields.tsx';
import {
  type TrackerFormInput,
  type TrackerFormState,
  useTrackerForm,
} from './use-tracker-form.ts';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import { Answer } from './components/Answer.tsx';
import './projects.css';
import './setup-page.css';

export interface IssueTrackerFormProps extends TrackerFormInput {
  onCancel: () => void;
  onChanged?: ((changed: boolean) => void) | undefined;
}

function Checks({
  checks,
  failed,
}: {
  checks: FormChecks;
  failed: string | undefined;
}): ReactElement {
  return (
    <div className="fd-tracker-form-checks">
      {failed !== undefined && (
        <Answer className="fd-setup-error" text={failed} />
      )}
      <ul className="fd-tracker-states">
        {checks.lines.map(({ key, text, mark }) => (
          <li key={key}>
            {text}
            {mark !== undefined && (
              <span
                className={
                  mark.missing ? 'fd-tracker-missing' : 'fd-tracker-in'
                }
              >
                {` · ${mark.text}`}
              </span>
            )}
          </li>
        ))}
      </ul>
      {checks.refusals.map((refusal) => (
        <p key={refusal} className="fd-tracker-warning">
          {refusal}
        </p>
      ))}
    </div>
  );
}

function FormActions({
  saving,
  blocked,
  kind,
  onCancel,
}: {
  saving: boolean;
  blocked: boolean;
  kind: TrackerKind;
  onCancel: () => void;
}): ReactElement {
  return (
    <div className="fd-project-settings-actions">
      <button
        type="submit"
        className="fd-control fd-dialog-button"
        data-primary="true"
        disabled={blocked}
      >
        <ButtonLabel
          label={SAVE}
          waitingLabel={checkingLabel(kind)}
          waiting={saving}
        />
      </button>
      <button
        type="button"
        className="fd-control fd-dialog-button"
        disabled={saving}
        onClick={onCancel}
      >
        Cancel
      </button>
    </div>
  );
}

function ConfirmDialog({
  kind,
  tracker,
  onCancel,
  onConfirm,
}: {
  kind: TrackerKind;
  tracker: ProjectTracker;
  onCancel: () => void;
  onConfirm: () => void;
}): ReactElement {
  return (
    <Dialog
      title={CONFIRM_TITLE}
      text={confirmText(kind, tracker)}
      cancelLabel="Cancel"
      onCancel={onCancel}
      danger={{ label: SAVE_AND_READ, onClick: onConfirm }}
    />
  );
}

function viewOf(form: TrackerFormState, input: TrackerFormInput) {
  const { state, last } = form.options;
  const shown = state.status === 'ok' ? state.options : last;
  const checks = trackerFormChecks(input.tracker, {
    values: form.values,
    team: form.team,
    states: state.status === 'ok' ? state.options.states : undefined,
    project: projectName(input.tracker, form.values, shown),
    refused: form.error?.missing ?? [],
    kind: form.kind,
  });
  return {
    shown,
    checks,
    blocked: form.saving || state.status !== 'ok' || checks.blocked,
    failed: state.status === 'failed' ? state.message : undefined,
    message: formMessage(form),
  };
}

function formMessage({ kind, error }: TrackerFormState): string | undefined {
  if (error === undefined) return undefined;
  const hidden =
    kind === 'jira' && (error.field === 'project' || error.field === 'token');
  return error.field === undefined || hidden ? error.message : undefined;
}

export function IssueTrackerForm({
  onCancel,
  onChanged,
  ...input
}: IssueTrackerFormProps): ReactElement {
  const id = useId();
  const form = useTrackerForm(input);
  const [confirming, setConfirming] = useState(false);
  useReportChanged(differs(form.values, form.initial), onChanged);
  useEffect(() => {
    form.fields.connection.current?.focus();
  }, []);
  const view = viewOf(form, input);
  return (
    <>
      <form
        className="fd-project-settings-form fd-tracker-form"
        noValidate
        aria-busy={form.saving}
        onSubmit={(event) => {
          event.preventDefault();
          if (view.blocked) return;
          if (view.checks.changesTracker) setConfirming(true);
          else void form.save();
        }}
      >
        <TrackerSelects id={id} form={form} input={input} shown={view.shown} />
        <Checks checks={view.checks} failed={view.failed} />
        <KeyFields
          id={id}
          form={form}
          ownKey={input.tracker.ownToken !== null}
        />
        <Answer className="fd-setup-error" text={view.message} />
        <FormActions
          saving={form.saving}
          blocked={view.blocked}
          kind={form.kind}
          onCancel={onCancel}
        />
      </form>
      {confirming && (
        <ConfirmDialog
          kind={form.kind}
          tracker={input.tracker}
          onCancel={() => {
            setConfirming(false);
          }}
          onConfirm={() => {
            setConfirming(false);
            void form.save();
          }}
        />
      )}
    </>
  );
}
