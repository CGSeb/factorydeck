import {
  type FormEvent,
  type ReactElement,
  type RefObject,
  useId,
  useRef,
  useState,
} from 'react';
import { FORM_STOPS, useDialogFocus } from './components/dialog-focus.ts';
import { errorProps } from './invite-dialog-state.ts';
import { DialogHeading } from './InviteLink.tsx';
import { useReportChanged } from './leave-guard.ts';
import type {
  TrackerField,
  TrackerInput,
  TrackerRefusal,
} from './trackers-api.ts';
import {
  CANCEL,
  LINEAR_KEY_HINT,
  SAVE,
  TRACKER_FIELDS,
  type TrackerFieldSpec,
} from './trackers-view.ts';
import './components/controls.css';
import './components/layout.css';
import './setup-page.css';
import './invitations.css';
import './projects.css';

export type TrackerFormOutcome<D> =
  { status: 'done'; value: D } | TrackerRefusal;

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
  paused?: boolean | undefined;
}

type Errors = Partial<Record<TrackerField | 'form', string>>;

type Inputs = Record<TrackerField, RefObject<HTMLInputElement | null>>;

interface TrackerForm {
  values: TrackerInput;
  change: (field: TrackerField, value: string) => void;
  errors: Errors;
  sending: boolean;
  submit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

function useTrackerForm<D>(
  { initial, ready, send, onDone }: TrackerDialogProps<D>,
  inputs: Inputs,
): TrackerForm {
  const [values, setValues] = useState<TrackerInput>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy.current || !ready(values)) return;
    busy.current = true;
    setSending(true);
    setErrors({});
    const outcome = await send(values);
    busy.current = false;
    setSending(false);
    if (outcome.status === 'done') {
      setValues((previous) => ({ ...previous, token: '' }));
      onDone(outcome.value);
      return;
    }
    if (outcome.status === 'invalid') {
      setErrors({ [outcome.field]: outcome.message });
      inputs[outcome.field].current?.focus();
      return;
    }
    setErrors({ form: outcome.message });
  }
  return {
    values,
    change: (field, value) => {
      setValues((previous) => ({ ...previous, [field]: value }));
    },
    errors,
    sending,
    submit,
  };
}

function described(
  inputId: string,
  error: string | undefined,
  hint: string | undefined,
): string | undefined {
  const ids = [
    hint === undefined ? undefined : `${inputId}-hint`,
    errorProps(inputId, error)['aria-describedby'],
  ].filter((id) => id !== undefined);
  return ids.length === 0 ? undefined : ids.join(' ');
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
        aria-describedby={described(inputId, error, hint)}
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

function TrackerFields({
  id,
  form,
  keyField,
  input,
}: {
  id: string;
  form: TrackerForm;
  keyField: TrackerKeyField | undefined;
  input: (field: TrackerField, element: HTMLInputElement | null) => void;
}): ReactElement {
  return (
    <>
      <dl className="fd-git-host-host fd-tracker-kind">
        <dt>Kind</dt>
        <dd>Linear</dd>
      </dl>
      <div className="fd-invite-fields">
        {TRACKER_FIELDS.map((spec) => (
          <Field
            key={spec.field}
            id={id}
            spec={spec}
            form={form}
            keyField={keyField}
            input={(element) => {
              input(spec.field, element);
            }}
          />
        ))}
      </div>
    </>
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

export function TrackerDialog<D>(props: TrackerDialogProps<D>): ReactElement {
  const { title, onClose, keyField } = props;
  const id = useId();
  const ids = { title: `${id}-title`, text: `${id}-text` };
  const dialog = useRef<HTMLDivElement>(null);
  const first = useDialogFocus<HTMLInputElement>(
    onClose,
    dialog,
    false,
    FORM_STOPS,
  );
  const inputs: Inputs = {
    name: useRef<HTMLInputElement | null>(null),
    team: useRef<HTMLInputElement | null>(null),
    token: useRef<HTMLInputElement | null>(null),
  };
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
        aria-describedby={ids.text}
      >
        <form
          noValidate
          aria-busy={form.sending}
          onSubmit={(event) => void form.submit(event)}
        >
          <DialogHeading ids={ids} title={title} text={LINEAR_KEY_HINT} />
          <TrackerFields
            id={id}
            form={form}
            keyField={keyField}
            input={(field, element) => {
              inputs[field].current = element;
              if (field === 'name') first.current = element;
            }}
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
