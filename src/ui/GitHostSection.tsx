import { type ReactElement, type RefObject, useId, useRef } from 'react';
import { Dialog } from './components/Dialog.tsx';
import { type RenderLink, renderAnchor } from './components/link.ts';
import { Panel } from './components/Panel.tsx';
import { Select } from './components/Select.tsx';
import {
  type GitHostForm,
  type GitHostSources,
  hostChoice,
  useGitHostForm,
} from './git-host-form.ts';
import {
  CHECKING,
  CHOOSE,
  DEFAULT_TOKENS_HREF,
  GIT_HOST,
  HOST_LABELS,
  NO_KEY_MESSAGE,
  REMOVE_TOKEN,
  REMOVING,
  SAVE_TOKEN,
  fallbackHost,
  removeQuestion,
  removeTokenText,
  usesGithubApp,
} from './git-host-view.ts';
import { errorProps } from './invite-dialog-state.ts';
import { useReportChanged } from './leave-guard.ts';
import { type DefaultTokenLink, TokenStateLine } from './TokenStateLine.tsx';
import { TokenChecked } from './TokenChecked.tsx';
import { TokenLinkLines } from './TokenLink.tsx';
import { projectTokenLink } from './token-links.ts';
import { described } from './automation-fields.tsx';
import type { DefaultTokensSet, ListedProject } from './projects-api.ts';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import { Answer } from './components/Answer.tsx';
import './invitations.css';
import './projects.css';
import './setup-page.css';

export interface GitHostSectionProps extends GitHostSources {
  project: ListedProject;
  secretKey: boolean;
  onSaved: (project: ListedProject) => void;
  onChanged?: ((changed: boolean) => void) | undefined;
  defaultTokens?: DefaultTokensSet | undefined;
  defaultTokensHref?: string | undefined;
  githubApp?: boolean | undefined;
  githubAppHref?: string | undefined;
  onReload?: (() => void) | undefined;
  renderLink?: RenderLink | undefined;
}

function HostField({
  id,
  form,
  select,
}: {
  id: string;
  form: GitHostForm;
  select: (element: HTMLButtonElement | null) => void;
}): ReactElement {
  const fieldId = `${id}-gitHost`;
  if (form.readOnly !== undefined) {
    return (
      <dl className="fd-git-host-host">
        <dt>Host</dt>
        <dd>{HOST_LABELS[form.readOnly]}</dd>
      </dl>
    );
  }
  return (
    <div className="fd-setup-field">
      <label htmlFor={fieldId}>Host</label>
      <Select
        triggerRef={select}
        id={fieldId}
        size="field"
        value={form.host}
        options={[
          ...(form.host === '' ? [{ value: '', label: CHOOSE }] : []),
          { value: 'github', label: HOST_LABELS.github },
          { value: 'gitlab', label: HOST_LABELS.gitlab },
        ]}
        invalid={form.errors.gitHost !== undefined}
        describedBy={
          errorProps(fieldId, form.errors.gitHost)['aria-describedby']
        }
        onChange={(host) => {
          form.changeHost(hostChoice(host));
        }}
      />
      <p id={`${fieldId}-error`} className="fd-setup-error" role="alert">
        {form.errors.gitHost}
      </p>
    </div>
  );
}

function TokenField({
  remote,
  id,
  form,
  input,
}: {
  remote: string;
  id: string;
  form: GitHostForm;
  input: (element: HTMLInputElement | null) => void;
}): ReactElement {
  const fieldId = `${id}-token`;
  const link = projectTokenLink(
    remote,
    form.readOnly ?? (form.host === '' ? undefined : form.host),
  );
  return (
    <div className="fd-setup-field">
      <label htmlFor={fieldId}>Token</label>
      <input
        ref={input}
        id={fieldId}
        name="token"
        type="password"
        autoComplete="new-password"
        spellCheck={false}
        value={form.token}
        {...described(fieldId, form.errors.token, link !== undefined)}
        onChange={(event) => {
          form.changeToken(event.currentTarget.value);
        }}
      />
      {link !== undefined && <TokenLinkLines fieldId={fieldId} link={link} />}
      <p id={`${fieldId}-error`} className="fd-setup-error" role="alert">
        {form.errors.token}
      </p>
    </div>
  );
}

function TokenActions({ form }: { form: GitHostForm }): ReactElement {
  return (
    <>
      <div className="fd-project-settings-actions fd-git-host-actions">
        <button
          type="submit"
          className="fd-control fd-dialog-button"
          data-primary="true"
          disabled={!form.canSave}
        >
          <ButtonLabel
            label={SAVE_TOKEN}
            waitingLabel={CHECKING}
            waiting={form.checking}
          />
        </button>
        <button
          type="button"
          className="fd-control fd-dialog-button fd-git-host-remove"
          disabled={!form.canRemove}
          onClick={form.openRemoval}
        >
          {REMOVE_TOKEN}
        </button>
        <TokenChecked text={form.checked} warning={form.warning} />
      </div>
      <Answer
        className="fd-setup-error fd-project-settings-missing"
        text={form.errors.form}
      />
    </>
  );
}

function RemoveTokenDialog({
  name,
  text,
  form,
}: {
  name: string;
  text: string;
  form: GitHostForm;
}): ReactElement | undefined {
  const { removal } = form;
  if (removal === undefined) return undefined;
  const removing = removal.state === 'removing';
  return (
    <Dialog
      title={removeQuestion(name)}
      text={text}
      cancelLabel="Cancel"
      onCancel={form.closeRemoval}
      danger={{
        label: REMOVE_TOKEN,
        waitingLabel: REMOVING,
        waiting: removing,
        onClick: () => void form.confirmRemoval(),
        disabled: removing,
      }}
    >
      {removal.state === 'failed' ? (
        <Answer className="fd-dialog-message" text={removal.message} />
      ) : undefined}
    </Dialog>
  );
}

function TokenBlock({
  id,
  project,
  form,
  link,
  token,
}: {
  id: string;
  project: ListedProject;
  form: GitHostForm;
  link: DefaultTokenLink;
  token: RefObject<HTMLInputElement | null>;
}): ReactElement {
  return (
    <div className="fd-raised fd-git-host-token">
      <TokenStateLine project={project} link={link} />
      {form.keyMissing && (
        <p className="fd-setup-hint fd-git-host-no-key">{NO_KEY_MESSAGE}</p>
      )}
      <TokenField
        remote={project.remote}
        id={id}
        form={form}
        input={(element) => {
          token.current = element;
        }}
      />
      <TokenActions form={form} />
    </div>
  );
}

export function GitHostSection({
  project,
  secretKey,
  saveToken,
  removeToken,
  onSaved,
  onChanged,
  defaultTokens,
  defaultTokensHref = DEFAULT_TOKENS_HREF,
  githubApp,
  githubAppHref,
  onReload,
  renderLink = renderAnchor,
}: GitHostSectionProps): ReactElement {
  const id = useId();
  const fallback = fallbackHost(project.remote, defaultTokens);
  const usesApp = usesGithubApp(project.remote, githubApp);
  const removal = removeTokenText(fallback, usesApp);
  const token = useRef<HTMLInputElement | null>(null);
  const gitHost = useRef<HTMLButtonElement | null>(null);
  const form = useGitHostForm({
    project,
    secretKey,
    fallback,
    reload: usesApp ? onReload : undefined,
    sources: { saveToken, removeToken },
    onSaved,
    inputs: { token, gitHost },
  });
  useReportChanged(form.changed, onChanged);
  return (
    <Panel heading={GIT_HOST}>
      <form
        className="fd-project-settings-form"
        noValidate
        aria-busy={form.checking}
        onSubmit={(event) => void form.save(event)}
      >
        <HostField
          id={id}
          form={form}
          select={(element) => {
            gitHost.current = element;
          }}
        />
        <TokenBlock
          id={id}
          project={project}
          form={form}
          link={{ href: defaultTokensHref, renderLink, appHref: githubAppHref }}
          token={token}
        />
      </form>
      <RemoveTokenDialog form={form} name={project.name} text={removal} />
    </Panel>
  );
}
