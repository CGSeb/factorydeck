import {
  type ReactElement,
  type RefObject,
  useId,
  useLayoutEffect,
  useRef,
} from 'react';
import type { Role } from './auth-api.ts';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import { DialogShell } from './components/DialogShell.tsx';
import { Select } from './components/Select.tsx';
import { FORM_STOPS, useDialogFocus } from './components/dialog-focus.ts';
import { type WriteClipboard, writeClipboard } from './frictions-api.ts';
import {
  type InviteForm as InviteFormState,
  errorProps,
  useInviteForm,
} from './invite-dialog-state.ts';
import {
  type CreatedInvitation,
  type InviteInput,
  type InviteOutcome,
} from './invitations-api.ts';
import './components/controls.css';
import './components/layout.css';
import './setup-page.css';
import './invitations.css';
import { DialogHeading, type Ids, InviteLink } from './InviteLink.tsx';

export { DONE, LINK_TITLE } from './InviteLink.tsx';

export {
  COPIED,
  COPIED_MS,
  COPY_FAILED,
  COPY_LINK,
  FAILED_MS,
} from './invite-dialog-state.ts';
import { Answer } from './components/Answer.tsx';

export const INVITE_TITLE = 'Invite';
export const INVITE_TEXT =
  'Create a link that lets one person join with the role you choose. You send the link yourself.';
export const CREATE_INVITATION = 'Create invitation';
export const CREATING = 'Creating…';
export const CANCEL = 'Cancel';

export type InviteDialogView =
  { kind: 'form' } | { kind: 'link'; invitation: CreatedInvitation };

export interface InviteDialogProps {
  view: InviteDialogView;
  origin: string;
  invite: (input: InviteInput) => Promise<InviteOutcome>;
  onCreated: (invitation: CreatedInvitation) => void;
  onClose: () => void;
  copy?: WriteClipboard | undefined;
}

const ROLE_OPTIONS: readonly { value: Role; label: string }[] = [
  { value: 'dev', label: 'Dev' },
  { value: 'manager', label: 'Manager' },
];

function InviteFields({
  form,
  email,
  role,
}: {
  form: InviteFormState;
  email: (element: HTMLInputElement | null) => void;
  role: RefObject<HTMLButtonElement | null>;
}): ReactElement {
  const id = useId();
  return (
    <div className="fd-invite-fields">
      <div className="fd-setup-field">
        <label htmlFor={`${id}-email`}>Email</label>
        <input
          ref={email}
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="off"
          value={form.values.email}
          {...errorProps(`${id}-email`, form.errors.email)}
          onChange={(event) => {
            form.change({ email: event.currentTarget.value });
          }}
        />
        <p id={`${id}-email-error`} className="fd-setup-error" role="alert">
          {form.errors.email}
        </p>
      </div>
      <div className="fd-setup-field">
        <label htmlFor={`${id}-role`}>Role</label>
        <Select
          triggerRef={role}
          id={`${id}-role`}
          size="field"
          value={form.values.role}
          options={ROLE_OPTIONS}
          invalid={form.errors.role !== undefined}
          describedBy={
            errorProps(`${id}-role`, form.errors.role)['aria-describedby']
          }
          onChange={(role) => {
            form.change({ role });
          }}
        />
        <p id={`${id}-role-error`} className="fd-setup-error" role="alert">
          {form.errors.role}
        </p>
      </div>
    </div>
  );
}

function InviteForm({
  ids,
  invite,
  onCreated,
  onClose,
  first,
}: {
  ids: Ids;
  invite: InviteDialogProps['invite'];
  onCreated: InviteDialogProps['onCreated'];
  onClose: () => void;
  first: RefObject<HTMLElement | null>;
}): ReactElement {
  const email = useRef<HTMLInputElement | null>(null);
  const role = useRef<HTMLButtonElement | null>(null);
  const form = useInviteForm(invite, onCreated, { email, role });
  return (
    <form
      noValidate
      aria-busy={form.sending}
      onSubmit={(event) => void form.submit(event)}
    >
      <DialogHeading ids={ids} title={INVITE_TITLE} text={INVITE_TEXT} />
      <InviteFields
        form={form}
        email={(element) => {
          email.current = element;
          first.current = element;
        }}
        role={role}
      />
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
          disabled={form.sending}
        >
          <ButtonLabel
            label={CREATE_INVITATION}
            waitingLabel={CREATING}
            waiting={form.sending}
          />
        </button>
      </div>
    </form>
  );
}

function ignore(): void {
  return undefined;
}

export function InviteDialog({
  view,
  origin,
  invite,
  onCreated,
  onClose,
  copy = writeClipboard,
}: InviteDialogProps): ReactElement {
  const title = useId();
  const text = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const cancel = view.kind === 'form' ? onClose : ignore;
  useLayoutEffect(() => {
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : undefined;
    return () => {
      if (opener?.isConnected === true) opener.focus();
    };
  }, []);
  const first = useDialogFocus<HTMLElement>(cancel, dialog, false, FORM_STOPS);
  const ids = { title, text };
  return (
    <DialogShell
      panel={dialog}
      labelledBy={title}
      describedBy={text}
      onBackdrop={cancel}
    >
      {view.kind === 'form' ? (
        <InviteForm
          ids={ids}
          invite={invite}
          onCreated={onCreated}
          onClose={onClose}
          first={first}
        />
      ) : (
        <InviteLink
          ids={ids}
          invitation={view.invitation}
          origin={origin}
          copy={copy}
          onClose={onClose}
        />
      )}
    </DialogShell>
  );
}
