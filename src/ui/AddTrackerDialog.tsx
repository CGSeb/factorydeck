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
import type {
  AddTracker,
  TrackerConnection,
  TrackerField,
  TrackerInput,
} from './trackers-api.ts';
import {
  ADD_CONNECTION,
  CANCEL,
  CHECKING_WITH_LINEAR,
  LINEAR_KEY_HINT,
  SAVE,
  canSave,
} from './trackers-view.ts';
import './components/controls.css';
import './components/layout.css';
import './setup-page.css';
import './invitations.css';
import './projects.css';

export interface AddTrackerDialogProps {
  addTracker: AddTracker;
  onAdded: (connection: TrackerConnection) => void;
  onClose: () => void;
}

type Errors = Partial<Record<TrackerField | 'form', string>>;

type Inputs = Record<TrackerField, RefObject<HTMLInputElement | null>>;

interface FieldSpec {
  field: TrackerField;
  label: string;
  type: 'text' | 'password';
  autoComplete: string;
  placeholder?: string;
}

const FIELDS: readonly FieldSpec[] = [
  { field: 'name', label: 'Name', type: 'text', autoComplete: 'off' },
  {
    field: 'team',
    label: 'Default team',
    type: 'text',
    autoComplete: 'off',
    placeholder: 'ENG',
  },
  {
    field: 'token',
    label: 'API key',
    type: 'password',
    autoComplete: 'new-password',
  },
];

function useAddTrackerForm(
  addTracker: AddTracker,
  onAdded: (connection: TrackerConnection) => void,
  inputs: Inputs,
): {
  values: TrackerInput;
  change: (field: TrackerField, value: string) => void;
  errors: Errors;
  sending: boolean;
  submit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
} {
  const [values, setValues] = useState<TrackerInput>({
    name: '',
    team: '',
    token: '',
  });
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy.current || !canSave(values)) return;
    busy.current = true;
    setSending(true);
    setErrors({});
    const outcome = await addTracker(values);
    busy.current = false;
    setSending(false);
    if (outcome.status === 'added') {
      setValues((previous) => ({ ...previous, token: '' }));
      onAdded(outcome.connection);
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

function Field({
  id,
  spec,
  form,
  input,
}: {
  id: string;
  spec: FieldSpec;
  form: ReturnType<typeof useAddTrackerForm>;
  input: (element: HTMLInputElement | null) => void;
}): ReactElement {
  const { field } = spec;
  const inputId = `${id}-${field}`;
  const error = form.errors[field];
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
        value={form.values[field]}
        {...errorProps(inputId, error)}
        onChange={(event) => {
          form.change(field, event.currentTarget.value);
        }}
      />
      <p id={`${inputId}-error`} className="fd-setup-error" role="alert">
        {error}
      </p>
    </div>
  );
}

function TrackerFields({
  id,
  form,
  input,
}: {
  id: string;
  form: ReturnType<typeof useAddTrackerForm>;
  input: (field: TrackerField, element: HTMLInputElement | null) => void;
}): ReactElement {
  return (
    <>
      <dl className="fd-git-host-host fd-tracker-kind">
        <dt>Kind</dt>
        <dd>Linear</dd>
      </dl>
      <div className="fd-invite-fields">
        {FIELDS.map((spec) => (
          <Field
            key={spec.field}
            id={id}
            spec={spec}
            form={form}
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
  onClose,
}: {
  form: ReturnType<typeof useAddTrackerForm>;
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
          disabled={form.sending || !canSave(form.values)}
        >
          {form.sending ? CHECKING_WITH_LINEAR : SAVE}
        </button>
      </div>
    </>
  );
}

export function AddTrackerDialog({
  addTracker,
  onAdded,
  onClose,
}: AddTrackerDialogProps): ReactElement {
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
  const form = useAddTrackerForm(addTracker, onAdded, inputs);
  return (
    <div
      className="fd-dialog-backdrop"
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
          <DialogHeading
            ids={ids}
            title={ADD_CONNECTION}
            text={LINEAR_KEY_HINT}
          />
          <TrackerFields
            id={id}
            form={form}
            input={(field, element) => {
              inputs[field].current = element;
              if (field === 'name') first.current = element;
            }}
          />
          <FormActions form={form} onClose={onClose} />
        </form>
      </div>
    </div>
  );
}
