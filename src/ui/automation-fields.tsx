import type { ReactElement, Ref } from 'react';

export function described(
  id: string,
  error: string | undefined,
  hint: boolean,
): { 'aria-invalid': boolean; 'aria-describedby': string | undefined } {
  const ids = [
    hint ? `${id}-hint` : '',
    error === undefined ? '' : `${id}-error`,
  ]
    .filter((part) => part !== '')
    .join(' ');
  return {
    'aria-invalid': error !== undefined,
    'aria-describedby': ids === '' ? undefined : ids,
  };
}

export function CheckField({
  id,
  label,
  checked,
  error,
  input,
  disabled = false,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  error: string | undefined;
  input: Ref<HTMLInputElement>;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}): ReactElement {
  return (
    <div className="fd-automation-check">
      <div className="fd-automation-check-row">
        <input
          ref={input}
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          {...described(id, error, false)}
          onChange={(event) => {
            onChange(event.currentTarget.checked);
          }}
        />
        <label htmlFor={id}>{label}</label>
      </div>
      <p id={`${id}-error`} className="fd-setup-error" role="alert">
        {error}
      </p>
    </div>
  );
}

export function FieldText({
  id,
  hint,
  error,
}: {
  id: string;
  hint: string;
  error: string | undefined;
}): ReactElement {
  return (
    <>
      <p id={`${id}-hint`} className="fd-setup-hint">
        {hint}
      </p>
      <p id={`${id}-error`} className="fd-setup-error" role="alert">
        {error}
      </p>
    </>
  );
}

export function TextField({
  id,
  name,
  label,
  hint,
  value,
  error,
  numeric,
  input,
  onChange,
}: {
  id: string;
  name: string;
  label: string;
  hint: string;
  value: string;
  error: string | undefined;
  numeric: boolean;
  input: Ref<HTMLInputElement>;
  onChange: (value: string) => void;
}): ReactElement {
  return (
    <div className="fd-setup-field">
      <label htmlFor={id}>{label}</label>
      <input
        ref={input}
        id={id}
        name={name}
        type="text"
        inputMode={numeric ? 'numeric' : undefined}
        autoComplete="off"
        spellCheck={false}
        value={value}
        {...described(id, error, true)}
        onChange={(event) => {
          onChange(event.currentTarget.value);
        }}
      />
      <FieldText id={id} hint={hint} error={error} />
    </div>
  );
}
