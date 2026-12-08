import { type ReactElement, useEffect, useId, useState } from 'react';
import { Dialog } from './components/Dialog.tsx';
import { useReportChanged } from './leave-guard.ts';
import { type FormChecks, trackerFormChecks } from './tracker-form-checks.ts';
import {
  CHECKING_LINEAR,
  CONFIRM_TEXT,
  CONFIRM_TITLE,
  SAVE,
  SAVE_AND_READ,
  differs,
  projectName,
} from './tracker-form-view.ts';
import { KeyFields, TrackerSelects } from './TrackerFormFields.tsx';
import {
  type TrackerFormInput,
  type TrackerFormState,
  useTrackerForm,
} from './use-tracker-form.ts';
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
        <p className="fd-setup-error" role="alert">
          {failed}
        </p>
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
  onCancel,
}: {
  saving: boolean;
  blocked: boolean;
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
        {saving ? CHECKING_LINEAR : SAVE}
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
  onCancel,
  onConfirm,
}: {
  onCancel: () => void;
  onConfirm: () => void;
}): ReactElement {
  return (
    <Dialog
      title={CONFIRM_TITLE}
      text={CONFIRM_TEXT}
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
  });
  return {
    shown,
    checks,
    blocked: form.saving || state.status !== 'ok' || checks.blocked,
    failed: state.status === 'failed' ? state.message : undefined,
    message: form.error?.field === undefined ? form.error?.message : undefined,
  };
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
        <p className="fd-setup-error" role="alert">
          {view.message}
        </p>
        <FormActions
          saving={form.saving}
          blocked={view.blocked}
          onCancel={onCancel}
        />
      </form>
      {confirming && (
        <ConfirmDialog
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
