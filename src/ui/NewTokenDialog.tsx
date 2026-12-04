import {
  type ReactElement,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
} from 'react';
import { CopyBlock, COPY } from './CliInstallGuide.tsx';
import { Icon } from './components/Icon.tsx';
import { FORM_STOPS, useDialogFocus } from './components/dialog-focus.ts';
import type { WriteClipboard } from './frictions-api.ts';
import {
  COPY_LABELS,
  type CopyState,
  errorProps,
  useCopyState,
} from './invite-dialog-state.ts';
import type {
  CreateRunnerToken,
  CreatedRunnerToken,
} from './runner-tokens-api.ts';
import {
  CANCEL,
  CREATE,
  CREATING,
  DONE,
  ENV_LINES_TITLE,
  NEW_TOKEN_TITLE,
  TOKEN_SHOWN_ONCE,
  envLines,
} from './runner-tokens-view.ts';
import { type NewTokenForm, useNewToken } from './runner-tokens-state.ts';
import './components/controls.css';
import './components/layout.css';
import './setup-page.css';
import './invitations.css';
import './cli-connections.css';
import './runners.css';

export interface NewTokenDialogProps {
  create: CreateRunnerToken;
  onCreated: () => void;
  onClose: () => void;
  origin: string;
  copy: WriteClipboard;
}

const COPY_TEXT: Readonly<Record<CopyState, string>> = {
  ...COPY_LABELS,
  idle: COPY,
};

function ignore(): void {
  return undefined;
}

function NameField({
  form,
  field,
}: {
  form: NewTokenForm;
  field: (element: HTMLInputElement | null) => void;
}): ReactElement {
  const id = useId();
  return (
    <div className="fd-invite-fields">
      <div className="fd-setup-field">
        <label htmlFor={`${id}-name`}>Name</label>
        <input
          ref={field}
          id={`${id}-name`}
          name="name"
          type="text"
          autoComplete="off"
          value={form.name}
          {...errorProps(`${id}-name`, form.error)}
          onChange={(event) => {
            form.change(event.currentTarget.value);
          }}
        />
        <p id={`${id}-name-error`} className="fd-setup-error" role="alert">
          {form.error}
        </p>
      </div>
    </div>
  );
}

function NameForm({
  form,
  titleId,
  field,
  onClose,
}: {
  form: NewTokenForm;
  titleId: string;
  field: (element: HTMLInputElement | null) => void;
  onClose: () => void;
}): ReactElement {
  return (
    <form
      noValidate
      aria-busy={form.sending}
      onSubmit={(event) => void form.submit(event)}
    >
      <h2 id={titleId} className="fd-dialog-title">
        {NEW_TOKEN_TITLE}
      </h2>
      <NameField form={form} field={field} />
      <div className="fd-dialog-actions">
        <button
          type="button"
          className="fd-control fd-dialog-button"
          disabled={form.sending}
          onClick={onClose}
        >
          {CANCEL}
        </button>
        <button
          type="submit"
          className="fd-control fd-dialog-button"
          data-primary="true"
          disabled={form.sending}
        >
          {form.sending ? CREATING : CREATE}
        </button>
      </div>
      <p className="fd-setup-error fd-runner-token-form-error" role="alert">
        {form.formError}
      </p>
    </form>
  );
}

function TokenField({
  token,
  copy,
}: {
  token: string;
  copy: WriteClipboard;
}): ReactElement {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [state, setState] = useCopyState();
  useEffect(() => {
    button.current?.focus();
  }, [token]);
  async function copyToken(): Promise<void> {
    try {
      await copy(token);
      setState('copied');
    } catch {
      setState('failed');
      input.current?.focus();
      input.current?.select();
    }
  }
  return (
    <div className="fd-setup-field fd-invite-link">
      <label htmlFor={`${id}-token`}>Token</label>
      <div className="fd-runner-token-field">
        <input
          ref={input}
          id={`${id}-token`}
          type="text"
          readOnly
          value={token}
          onFocus={(event) => {
            event.currentTarget.select();
          }}
        />
        <button
          ref={button}
          type="button"
          className="fd-control fd-cli-guide-button fd-cli-guide-copy"
          aria-describedby={`${id}-token`}
          onClick={() => void copyToken()}
        >
          <Icon name="copy" size={16} />
          {COPY_TEXT[state]}
        </button>
      </div>
      <span className="fd-visually-hidden" role="status">
        {state === 'idle' ? '' : COPY_TEXT[state]}
      </span>
    </div>
  );
}

function TokenShown({
  created,
  titleId,
  textId,
  origin,
  copy,
  onClose,
}: {
  created: CreatedRunnerToken;
  titleId: string;
  textId: string;
  origin: string;
  copy: WriteClipboard;
  onClose: () => void;
}): ReactElement {
  return (
    <>
      <h2 id={titleId} className="fd-dialog-title">
        {NEW_TOKEN_TITLE}
      </h2>
      <p id={textId} className="fd-dialog-text">
        {TOKEN_SHOWN_ONCE}
      </p>
      <TokenField token={created.token} copy={copy} />
      <div className="fd-runner-token-env">
        <p>{ENV_LINES_TITLE}</p>
        <CopyBlock text={envLines(origin, created.token)} copy={copy} />
      </div>
      <div className="fd-dialog-actions">
        <button
          type="button"
          className="fd-control fd-dialog-button"
          data-primary="true"
          onClick={onClose}
        >
          {DONE}
        </button>
      </div>
    </>
  );
}

function useOpenerFocus(): void {
  useLayoutEffect(() => {
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : undefined;
    return () => {
      if (opener?.isConnected === true) opener.focus();
    };
  }, []);
}

export function NewTokenDialog({
  create,
  onCreated,
  onClose,
  origin,
  copy,
}: NewTokenDialogProps): ReactElement {
  const titleId = useId();
  const textId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement | null>(null);
  const form = useNewToken(create, onCreated, field);
  const closable = !form.sending && form.created === undefined;
  const cancel = closable ? onClose : ignore;
  useOpenerFocus();
  const first = useDialogFocus<HTMLElement>(cancel, dialog, false, FORM_STOPS);
  const setField = (element: HTMLInputElement | null): void => {
    field.current = element;
    first.current = element;
  };
  return (
    <div
      className="fd-dialog-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) cancel();
      }}
    >
      <div
        ref={dialog}
        className="fd-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        {...(form.created === undefined ? {} : { 'aria-describedby': textId })}
      >
        {form.created === undefined ? (
          <NameForm
            form={form}
            titleId={titleId}
            field={setField}
            onClose={onClose}
          />
        ) : (
          <TokenShown
            created={form.created}
            titleId={titleId}
            textId={textId}
            origin={origin}
            copy={copy}
            onClose={onClose}
          />
        )}
      </div>
    </div>
  );
}
