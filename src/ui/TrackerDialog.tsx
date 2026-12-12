import {
  type ReactElement,
  type RefObject,
  useId,
  useRef,
  useState,
} from 'react';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import { DialogShell } from './components/DialogShell.tsx';
import { LINK_STOPS, useDialogFocus } from './components/dialog-focus.ts';
import { DialogHeading } from './InviteLink.tsx';
import { KeyHelpLine, TrackerKindHeading } from './TrackerKindSwitch.tsx';
import { useReportChanged } from './leave-guard.ts';
import {
  type TrackerForm,
  type TrackerFormOutcome,
  type TrackerInputs,
  describedBy,
  useTrackerForm,
} from './tracker-dialog-form.ts';
import type { TrackerInput } from './trackers-api.ts';
import { CANCEL, SAVE, type TrackerFieldSpec } from './trackers-view.ts';
import { Answer } from './components/Answer.tsx';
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
  fade,
}: {
  id: string;
  spec: TrackerFieldSpec;
  form: TrackerForm;
  keyField: TrackerKeyField | undefined;
  input: (element: HTMLInputElement | null) => void;
  fade: boolean;
}): ReactElement {
  const { field } = spec;
  const inputId = `${id}-${field}`;
  const error = form.errors[field];
  const hint = field === 'token' ? keyField?.hint : undefined;
  const classes = ['fd-setup-field'];
  if (field === 'token') classes.push('fd-tracker-field-wide');
  if (fade && field !== 'name') classes.push('fd-fade');
  return (
    <div className={classes.join(' ')}>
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

function TrackerFields({
  id,
  form,
  keyField,
  chooseKind,
  faded,
  first,
  inputs,
}: {
  id: string;
  form: TrackerForm;
  keyField: TrackerKeyField | undefined;
  chooseKind: boolean;
  faded: boolean;
  first: RefObject<HTMLElement | null>;
  inputs: RefObject<TrackerInputs>;
}): ReactElement {
  return (
    <div
      className="fd-invite-fields fd-tracker-fields"
      data-columns={chooseKind ? 'two' : undefined}
    >
      {form.fields.map((spec) => (
        <Field
          key={
            faded && spec.field !== 'name'
              ? `${form.values.kind}-${spec.field}`
              : spec.field
          }
          id={id}
          spec={spec}
          form={form}
          keyField={keyField}
          fade={faded}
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
      <Answer
        className="fd-setup-error fd-invite-form-error"
        text={form.errors.form}
      />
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
          <ButtonLabel
            label={SAVE}
            waitingLabel={sendingLabel}
            waiting={form.sending}
          />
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

function Heading({
  chooseKind,
  ids,
  title,
  faded,
  form,
  first,
  onFade,
}: {
  chooseKind: boolean;
  ids: { title: string; text: string };
  title: string;
  faded: boolean;
  form: TrackerForm;
  first: RefObject<HTMLElement | null>;
  onFade: () => void;
}): ReactElement {
  if (!chooseKind) {
    return (
      <DialogHeading
        ids={ids}
        title={title}
        text={<KeyHelpLine kind={form.values.kind} />}
      />
    );
  }
  return (
    <TrackerKindHeading
      ids={ids}
      title={title}
      faded={faded}
      kind={form.values.kind}
      disabled={form.sending}
      first={first}
      onChange={(kind) => {
        onFade();
        form.changeKind(kind);
      }}
    />
  );
}

export function TrackerDialog<D>(props: TrackerDialogProps<D>): ReactElement {
  const { title, onClose, keyField, site } = props;
  const id = useId();
  const ids = { title: `${id}-title`, text: `${id}-text` };
  const siteId = `${id}-site`;
  const dialog = useRef<HTMLDivElement>(null);
  const first = useDialogFocus<HTMLElement>(onClose, dialog, false, LINK_STOPS);
  const inputs = useRef<TrackerInputs>({});
  const form = useTrackerForm(props, inputs);
  const [faded, setFaded] = useState(false);
  const chooseKind = props.chooseKind === true;
  useReportChanged(props.changed(form.values), props.onChanged);
  return (
    <DialogShell
      panel={dialog}
      labelledBy={ids.title}
      describedBy={site === undefined ? ids.text : `${ids.text} ${siteId}`}
      onBackdrop={onClose}
      inert={props.paused === true}
    >
      <form
        noValidate
        aria-busy={form.sending}
        onSubmit={(event) => void form.submit(event)}
      >
        <Heading
          chooseKind={chooseKind}
          ids={ids}
          title={title}
          faded={faded}
          form={form}
          first={first}
          onFade={() => {
            setFaded(true);
          }}
        />
        <SiteLine id={siteId} site={site} />
        <TrackerFields
          id={id}
          form={form}
          keyField={keyField}
          chooseKind={chooseKind}
          faded={faded}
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
    </DialogShell>
  );
}
