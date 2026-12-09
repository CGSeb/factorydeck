import { type ReactElement, type RefObject, useId, useRef } from 'react';
import { FORM_STOPS, useDialogFocus } from './components/dialog-focus.ts';
import { Select } from './components/Select.tsx';
import { DialogHeading } from './InviteLink.tsx';
import { useReportChanged } from './leave-guard.ts';
import {
  type TrackerForm,
  type TrackerFormOutcome,
  type TrackerInputs,
  describedBy,
  useTrackerForm,
} from './tracker-dialog-form.ts';
import type { TrackerInput } from './trackers-api.ts';
import {
  CANCEL,
  KIND,
  KIND_OPTIONS,
  SAVE,
  type TrackerFieldSpec,
  keyLine,
} from './trackers-view.ts';
import './components/controls.css';
import './components/layout.css';
import './setup-page.css';
import './invitations.css';
import './projects.css';

export type { TrackerFormOutcome };

export interface TrackerKeyField {
  hint?: string | undefined;
  disabled?: boolean | undefined;
}

export interface TrackerDialogProps<D> {
  title: string;
  initial: TrackerInput;
  ready: (values: TrackerInput) => boolean;
  changed: (values: TrackerInput) => boolean;
  sendingLabel: (values: TrackerInput) => string;
  send: (values: TrackerInput) => Promise<TrackerFormOutcome<D>>;
  onDone: (value: D) => void;
  onClose: () => void;
  onChanged?: ((changed: boolean) => void) | undefined;
  keyField?: TrackerKeyField | undefined;
  chooseKind?: boolean | undefined;
  site?: string | undefined;
  paused?: boolean | undefined;
}

function Field({
  id,
  spec,
  form,
  keyField,
  input,
}: {
  id: string;
  spec: TrackerFieldSpec;
  form: TrackerForm;
  keyField: TrackerKeyField | undefined;
  input: (element: HTMLInputElement | null) => void;
}): ReactElement {
  const { field } = spec;
  const inputId = `${id}-${field}`;
  const error = form.errors[field];
  const hint = field === 'token' ? keyField?.hint : undefined;
  return (
    <div className="fd-setup-field">
      <label htmlFor={inputId}>{spec.label}</label>
      <input
        ref={input}
        id={inputId}
        name={field}
        type={spec.type}
        autoComplete={spec.autoComplete}
        spellCheck={false}
        placeholder={spec.placeholder}
        readOnly={form.sending}
        disabled={field === 'token' && keyField?.disabled === true}
        value={form.values[field]}
        aria-invalid={error !== undefined}
        aria-describedby={describedBy(inputId, error, hint)}
        onChange={(event) => {
          form.change(field, event.currentTarget.value);
        }}
      />
      {hint !== undefined && (
        <p id={`${inputId}-hint`} className="fd-setup-hint">
          {hint}
        </p>
      )}
      <p id={`${inputId}-error`} className="fd-setup-error" role="alert">
        {error}
      </p>
    </div>
  );
}

function KindField({
  id,
  form,
  trigger,
}: {
  id: string;
  form: TrackerForm;
  trigger: (element: HTMLButtonElement | null) => void;
}): ReactElement {
  return (
    <div className="fd-setup-field">
      <label htmlFor={`${id}-kind`}>{KIND}</label>
      <Select
        triggerRef={trigger}
        id={`${id}-kind`}
        size="field"
        value={form.values.kind}
        options={KIND_OPTIONS}
        disabled={form.sending}
        onChange={form.changeKind}
      />
      <p className="fd-setup-error" />
    </div>
  );
}

function TrackerFields({
  id,
  form,
  keyField,
  chooseKind,
  first,
  inputs,
}: {
  id: string;
  form: TrackerForm;
  keyField: TrackerKeyField | undefined;
  chooseKind: boolean;
  first: RefObject<HTMLElement | null>;
  inputs: RefObject<TrackerInputs>;
}): ReactElement {
  return (
    <div className="fd-invite-fields">
      {chooseKind && (
        <KindField
          id={id}
          form={form}
          trigger={(element) => {
            first.current = element;
          }}
        />
      )}
      {form.fields.map((spec) => (
        <Field
          key={spec.field}
          id={id}
          spec={spec}
          form={form}
          keyField={keyField}
          input={(element) => {
            inputs.current[spec.field] = element;
            if (!chooseKind && spec.field === 'name') first.current = element;
          }}
        />
      ))}
    </div>
  );
}

function FormActions({
  form,
  ready,
  sendingLabel,
  onClose,
}: {
  form: TrackerForm;
  ready: boolean;
  sendingLabel: string;
  onClose: () => void;
}): ReactElement {
  return (
    <>
      <p className="fd-setup-error fd-invite-form-error" role="alert">
        {form.errors.form}
      </p>
      <div className="fd-dialog-actions">
        <button
          type="button"
          className="fd-control fd-dialog-button"
          onClick={onClose}
        >
          {CANCEL}
        </button>
        <button
          type="submit"
          className="fd-control fd-dialog-button"
          data-primary="true"
          disabled={form.sending || !ready}
        >
          {form.sending ? sendingLabel : SAVE}
        </button>
      </div>
    </>
  );
}

function SiteLine({
  id,
  site,
}: {
  id: string;
  site: string | undefined;
}): ReactElement | undefined {
  if (site === undefined) return undefined;
  return (
    <p id={id} className="fd-dialog-text fd-tracker-site">
      {site}
    </p>
  );
}

export function TrackerDialog<D>(props: TrackerDialogProps<D>): ReactElement {
  const { title, onClose, keyField, site } = props;
  const id = useId();
  const ids = { title: `${id}-title`, text: `${id}-text` };
  const siteId = `${id}-site`;
  const dialog = useRef<HTMLDivElement>(null);
  const first = useDialogFocus<HTMLElement>(onClose, dialog, false, FORM_STOPS);
  const inputs = useRef<TrackerInputs>({});
  const form = useTrackerForm(props, inputs);
  useReportChanged(props.changed(form.values), props.onChanged);
  return (
    <div
      className="fd-dialog-backdrop"
      inert={props.paused === true}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialog}
        className="fd-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={ids.title}
        aria-describedby={
          site === undefined ? ids.text : `${ids.text} ${siteId}`
        }
      >
        <form
          noValidate
          aria-busy={form.sending}
          onSubmit={(event) => void form.submit(event)}
        >
          <DialogHeading
            ids={ids}
            title={title}
            text={keyLine(form.values.kind)}
          />
          <SiteLine id={siteId} site={site} />
          <TrackerFields
            id={id}
            form={form}
            keyField={keyField}
            chooseKind={props.chooseKind === true}
            first={first}
            inputs={inputs}
          />
          <FormActions
            form={form}
            ready={props.ready(form.values)}
            sendingLabel={props.sendingLabel(form.values)}
            onClose={onClose}
          />
        </form>
      </div>
    </div>
  );
}
