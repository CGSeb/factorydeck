import {
  type ReactElement,
  type RefObject,
  useEffect,
  useId,
  useRef,
} from 'react';
import { EVENTS, type WebhookKind } from '../notifications/types.ts';
import { described } from './automation-fields.tsx';
import { Answer } from './components/Answer.tsx';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import { Select } from './components/Select.tsx';
import {
  type WebhookFormState,
  fieldError,
  urlHintText,
} from './use-webhook-form.ts';
import type { WebhookField } from './webhooks-api.ts';
import {
  CANCEL,
  ENABLED,
  ENABLED_HINT,
  EVENTS_LEGEND,
  KEEP_URL,
  KIND,
  KIND_OPTIONS,
  NAME,
  NAME_HINT,
  SAVE_WEBHOOK,
  SAVING_WEBHOOK,
  URL_LABEL,
  WEBHOOK_REMOVED,
  eventLabel,
  kindLabel,
} from './webhooks-view.ts';
import { withEvent } from './webhook-form.ts';
import './notifications.css';
import './projects.css';
import './setup-page.css';

export interface WebhookFormProps {
  form: WebhookFormState;
}

type Refs = Record<WebhookField, RefObject<HTMLElement | null>>;

function KindField({
  id,
  form,
  trigger,
}: {
  id: string;
  form: WebhookFormState;
  trigger: RefObject<HTMLButtonElement | null>;
}): ReactElement {
  const fieldId = `${id}-kind`;
  const error = fieldError(form, 'kind');
  const edit = form.target?.mode === 'edit';
  return (
    <div className="fd-setup-field fd-webhook-form-kind">
      {edit ? (
        <>
          <span className="fd-webhook-form-label">{KIND}</span>
          <span className="fd-webhook-form-value">
            {kindLabel(form.values.kind)}
          </span>
        </>
      ) : (
        <>
          <label htmlFor={fieldId}>{KIND}</label>
          <Select<WebhookKind>
            triggerRef={trigger}
            id={fieldId}
            size="field"
            value={form.values.kind}
            options={KIND_OPTIONS}
            invalid={error !== undefined}
            describedBy={described(fieldId, error, false)['aria-describedby']}
            onChange={form.changeKind}
          />
        </>
      )}
      <p id={`${fieldId}-error`} className="fd-setup-error" role="alert">
        {error}
      </p>
    </div>
  );
}

function TextInput({
  id,
  name,
  label,
  hint,
  form,
  input,
  placeholder,
  disabled,
}: {
  id: string;
  name: 'name' | 'url';
  label: string;
  hint: string;
  form: WebhookFormState;
  input: RefObject<HTMLInputElement | null>;
  placeholder?: string | undefined;
  disabled?: boolean | undefined;
}): ReactElement {
  const fieldId = `${id}-${name}`;
  const error = fieldError(form, name);
  return (
    <div className={`fd-setup-field fd-webhook-form-${name}`}>
      <label htmlFor={fieldId}>{label}</label>
      <input
        ref={input}
        id={fieldId}
        name={name}
        type="text"
        autoComplete="off"
        spellCheck={false}
        value={form.values[name]}
        placeholder={placeholder}
        disabled={disabled}
        {...described(fieldId, error, true)}
        onChange={(event) => {
          form.change({ [name]: event.currentTarget.value });
        }}
      />
      <p id={`${fieldId}-hint`} className="fd-setup-hint">
        {hint}
      </p>
      <p id={`${fieldId}-error`} className="fd-setup-error" role="alert">
        {error}
      </p>
    </div>
  );
}

function EventsField({
  id,
  form,
  first,
}: {
  id: string;
  form: WebhookFormState;
  first: RefObject<HTMLInputElement | null>;
}): ReactElement {
  const error = fieldError(form, 'events');
  const errorId = `${id}-events-error`;
  return (
    <fieldset
      className="fd-webhook-form-events"
      aria-describedby={error === undefined ? undefined : errorId}
    >
      <legend>{EVENTS_LEGEND}</legend>
      {EVENTS.map((event, index) => (
        <div key={event} className="fd-automation-check-row">
          <input
            ref={index === 0 ? first : undefined}
            id={`${id}-event-${event}`}
            type="checkbox"
            checked={form.values.events.includes(event)}
            aria-invalid={error !== undefined}
            onChange={(change) => {
              form.change({
                events: withEvent(
                  form.values.events,
                  event,
                  change.currentTarget.checked,
                ),
              });
            }}
          />
          <label htmlFor={`${id}-event-${event}`}>{eventLabel(event)}</label>
        </div>
      ))}
      <p id={errorId} className="fd-setup-error" role="alert">
        {error}
      </p>
    </fieldset>
  );
}

function EnabledField({
  id,
  form,
  input,
}: {
  id: string;
  form: WebhookFormState;
  input: RefObject<HTMLInputElement | null>;
}): ReactElement {
  const fieldId = `${id}-enabled`;
  const error = fieldError(form, 'enabled');
  return (
    <div className="fd-webhook-form-enabled">
      <div className="fd-automation-check-row">
        <input
          ref={input}
          id={fieldId}
          type="checkbox"
          checked={form.values.enabled}
          {...described(fieldId, error, true)}
          onChange={(event) => {
            form.change({ enabled: event.currentTarget.checked });
          }}
        />
        <label htmlFor={fieldId}>{ENABLED}</label>
      </div>
      <p id={`${fieldId}-hint`} className="fd-setup-hint">
        {ENABLED_HINT}
      </p>
      <p id={`${fieldId}-error`} className="fd-setup-error" role="alert">
        {error}
      </p>
    </div>
  );
}

function Actions({ form }: { form: WebhookFormState }): ReactElement {
  return (
    <div className="fd-project-settings-actions fd-webhook-form-actions">
      <button
        type="submit"
        className="fd-control fd-dialog-button"
        data-primary="true"
        disabled={!form.canSave}
      >
        <ButtonLabel
          label={SAVE_WEBHOOK}
          waitingLabel={SAVING_WEBHOOK}
          waiting={form.saving}
        />
      </button>
      <button
        type="button"
        className="fd-control fd-dialog-button"
        disabled={form.saving}
        onClick={form.cancel}
      >
        {CANCEL}
      </button>
    </div>
  );
}

function useFormFocus(form: WebhookFormState, refs: Refs): void {
  const edit = form.target?.mode === 'edit';
  useEffect(() => {
    (edit ? refs.name : refs.kind).current?.focus();
  }, []);
  const failed = form.errors.field;
  useEffect(() => {
    if (failed !== undefined) refs[failed.field].current?.focus();
  }, [failed, refs]);
}

export function WebhookForm({ form }: WebhookFormProps): ReactElement {
  const id = useId();
  const kind = useRef<HTMLButtonElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const url = useRef<HTMLInputElement>(null);
  const events = useRef<HTMLInputElement>(null);
  const enabled = useRef<HTMLInputElement>(null);
  const refs = useRef<Refs>({ kind, name, url, events, enabled }).current;
  useFormFocus(form, refs);
  const edit = form.target?.mode === 'edit';
  return (
    <form
      className="fd-webhook-form"
      noValidate
      aria-busy={form.saving}
      onSubmit={(event) => {
        event.preventDefault();
        void form.save();
      }}
    >
      <div className="fd-webhook-form-fields">
        <KindField id={id} form={form} trigger={kind} />
        <TextInput
          id={id}
          name="name"
          label={NAME}
          hint={NAME_HINT}
          form={form}
          input={name}
        />
        <TextInput
          id={id}
          name="url"
          label={URL_LABEL}
          hint={urlHintText(form)}
          form={form}
          input={url}
          placeholder={edit ? KEEP_URL : undefined}
          disabled={!form.urlEnabled}
        />
      </div>
      <EventsField id={id} form={form} first={events} />
      <EnabledField id={id} form={form} input={enabled} />
      <Actions form={form} />
      <Answer
        className="fd-setup-error fd-webhook-form-answer"
        text={form.removed ? WEBHOOK_REMOVED : form.errors.form}
      />
    </form>
  );
}
