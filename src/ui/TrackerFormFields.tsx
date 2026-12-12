import type { ReactElement } from 'react';
import { CheckField, described } from './automation-fields.tsx';
import { Select, type SelectOption } from './components/Select.tsx';
import type { LinearOptions } from './project-tracker-api.ts';
import { JIRA_PROJECT } from './project-tracker-view.ts';
import type { TrackerFormField } from './project-tracker-save.ts';
import {
  KEEP_PROJECT_KEY,
  OWN_KEY,
  REMOVE_KEY,
  USE_CONNECTION_KEY,
  connectionOptions,
  labelOptions,
  projectOptions,
  teamOptions,
} from './tracker-form-view.ts';
import type { TrackerFormInput, TrackerFormState } from './use-tracker-form.ts';
import { NewTabLink } from './TokenLink.tsx';
import { LINEAR_KEY_URL } from './token-links.ts';
import { LINEAR_KEY_LINK } from './trackers-view.ts';
import './setup-page.css';

export interface FieldsProps {
  id: string;
  form: TrackerFormState;
  input: TrackerFormInput;
  shown: LinearOptions | undefined;
}

function SelectField({
  id,
  field,
  label,
  form,
  options,
  value,
  disabled,
  onChange,
}: {
  id: string;
  field: Exclude<TrackerFormField, 'token'>;
  label: string;
  form: TrackerFormState;
  options: SelectOption<string>[];
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}): ReactElement {
  const fieldId = `${id}-${field}`;
  const error = form.error?.field === field ? form.error.message : undefined;
  return (
    <div className="fd-setup-field">
      <label htmlFor={fieldId}>{label}</label>
      <Select
        triggerRef={form.fields[field]}
        id={fieldId}
        size="field"
        value={value}
        options={options}
        disabled={disabled || form.saving}
        invalid={error !== undefined}
        describedBy={described(fieldId, error, false)['aria-describedby']}
        onChange={onChange}
      />
      <p id={`${fieldId}-error`} className="fd-setup-error" role="alert">
        {error}
      </p>
    </div>
  );
}

function ConnectionAndTeam({
  id,
  form,
  input,
  shown,
}: FieldsProps): ReactElement {
  const { values } = form;
  return (
    <>
      <SelectField
        id={id}
        field="connection"
        label="Connection"
        form={form}
        options={connectionOptions(input.connections, input.tracker)}
        value={String(values.connection)}
        disabled={false}
        onChange={(value) => {
          form.changeConnection(Number(value));
        }}
      />
      <SelectField
        id={id}
        field="team"
        label={form.kind === 'jira' ? JIRA_PROJECT : 'Team'}
        form={form}
        options={teamOptions(
          values,
          input.connections,
          shown,
          form.kind === 'jira' ? input.tracker : undefined,
        )}
        value={values.team}
        disabled={form.options.state.status === 'loading'}
        onChange={form.changeTeam}
      />
    </>
  );
}

export function TrackerSelects(props: FieldsProps): ReactElement {
  const { id, form, input, shown } = props;
  const { values } = form;
  const disabled = form.options.state.status !== 'ok';
  return (
    <>
      <ConnectionAndTeam {...props} />
      {form.kind === 'linear' && (
        <SelectField
          id={id}
          field="project"
          label="Linear project"
          form={form}
          options={projectOptions(input.tracker, shown)}
          value={values.project}
          disabled={disabled}
          onChange={(project) => {
            form.change({ project });
          }}
        />
      )}
      <SelectField
        id={id}
        field="label"
        label="Label"
        form={form}
        options={labelOptions(input.tracker, values, shown)}
        value={values.label}
        disabled={disabled}
        onChange={(label) => {
          form.change({ label });
        }}
      />
    </>
  );
}

export function KeyFields({
  id,
  form,
  ownKey,
}: {
  id: string;
  form: TrackerFormState;
  ownKey: boolean;
}): ReactElement | undefined {
  if (form.kind === 'jira') return undefined;
  const fieldId = `${id}-token`;
  const error = form.error?.field === 'token' ? form.error.message : undefined;
  return (
    <>
      <div className="fd-setup-field">
        <label htmlFor={fieldId}>{OWN_KEY}</label>
        <input
          ref={form.fields.token}
          id={fieldId}
          name="token"
          type="password"
          autoComplete="new-password"
          spellCheck={false}
          value={form.values.token}
          readOnly={form.saving}
          disabled={form.values.removeKey}
          {...described(fieldId, error, true)}
          onChange={(event) => {
            form.change({ token: event.currentTarget.value });
          }}
        />
        <p className="fd-token-link">
          <NewTabLink href={LINEAR_KEY_URL}>{LINEAR_KEY_LINK}</NewTabLink>
        </p>
        <p id={`${fieldId}-hint`} className="fd-setup-hint fd-token-hint">
          {ownKey ? KEEP_PROJECT_KEY : USE_CONNECTION_KEY}
        </p>
        <p id={`${fieldId}-error`} className="fd-setup-error" role="alert">
          {error}
        </p>
      </div>
      {ownKey && (
        <CheckField
          id={`${id}-remove-key`}
          label={REMOVE_KEY}
          checked={form.values.removeKey}
          error={undefined}
          input={null}
          disabled={form.saving}
          onChange={(removeKey) => {
            form.change({ removeKey, token: '' });
          }}
        />
      )}
    </>
  );
}
