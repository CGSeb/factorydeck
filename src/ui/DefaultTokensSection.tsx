import { allDefined } from './maybe.ts';
import { type ReactElement, useId } from 'react';
import { Dialog } from './components/Dialog.tsx';
import { Panel } from './components/Panel.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import type { DefaultToken, DefaultTokenHost } from './default-tokens-api.ts';
import {
  type BlockForm,
  type BlockProps,
  type BlockRemovalControl,
  useBlockForm,
  useScrolledTo,
  useTyped,
} from './default-token-block.ts';
import {
  type DefaultTokensSources,
  type MaybeDefaultTokensSources,
  useDefaultTokens,
} from './default-tokens-state.ts';
import { formatDateTime } from './format.ts';
import {
  CHECKING,
  DEFAULT_TOKENS,
  DEFAULT_TOKENS_HINT,
  DEFAULT_TOKENS_ID,
  LEAVE_TOKEN,
  NO_KEY_MESSAGE,
  NO_TOKEN,
  REMOVE_TOKEN,
  REMOVING,
  SAVE_TOKEN,
  TOKEN_CHECKED,
  TOKEN_LOST,
  defaultTokenTitle,
  removeDefaultQuestion,
  stopUpdatingProjects,
  tokenSetBy,
  usedBy,
} from './git-host-view.ts';
import { described } from './automation-fields.tsx';
import { useLeaveGuard } from './leave-guard.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { formatAddedDate } from './projects-view.ts';
import { TokenChecked } from './TokenChecked.tsx';
import { TokenLinkLines } from './TokenLink.tsx';
import { defaultTokenLink } from './token-links.ts';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import { Answer } from './components/Answer.tsx';
import './invitations.css';
import './projects.css';
import './setup-page.css';

export type { DefaultTokensSources, MaybeDefaultTokensSources };

export interface DefaultTokensSectionProps extends DefaultTokensSources {
  onChanged?: (() => void) | undefined;
  locked?: boolean | undefined;
}

const LOADING = 'Loading…';

function StateLine({
  entry,
}: {
  entry: DefaultToken | undefined;
}): ReactElement {
  if (entry === undefined) {
    return <p className="fd-git-host-state">{LOADING}</p>;
  }
  const at = entry.tokenSetAt;
  if (!entry.tokenSet || at === null) {
    return <p className="fd-git-host-state">{NO_TOKEN}</p>;
  }
  return (
    <p className="fd-git-host-state">
      Token set on{' '}
      <time dateTime={at} title={formatDateTime(at)}>
        {formatAddedDate(at)}
      </time>
      {tokenSetBy(entry)}
      {usedBy(entry.projects)}
    </p>
  );
}

function RemoveDialog({
  host,
  control,
}: {
  host: DefaultTokenHost;
  control: BlockRemovalControl;
}): ReactElement | undefined {
  const { removal } = control;
  if (removal === undefined) return undefined;
  const removing = removal.state === 'removing';
  return (
    <Dialog
      title={removeDefaultQuestion(host)}
      text={stopUpdatingProjects(removal.projects)}
      cancelLabel="Cancel"
      onCancel={control.close}
      danger={{
        label: REMOVE_TOKEN,
        waitingLabel: REMOVING,
        waiting: removing,
        onClick: () => void control.confirm(),
      }}
    >
      {removal.state === 'failed' ? (
        <Answer className="fd-dialog-message" text={removal.message} />
      ) : undefined}
    </Dialog>
  );
}

function TokenField({
  form,
  host,
}: {
  form: BlockForm;
  host: DefaultTokenHost;
}): ReactElement {
  const fieldId = `${useId()}-token`;
  return (
    <div className="fd-setup-field">
      <label htmlFor={fieldId}>Token</label>
      <input
        ref={form.field}
        id={fieldId}
        name="token"
        type="password"
        autoComplete="new-password"
        spellCheck={false}
        disabled={!form.loaded}
        value={form.token}
        {...described(fieldId, form.errors.token, true)}
        onChange={(event) => {
          form.change(event.currentTarget.value);
        }}
      />
      <TokenLinkLines fieldId={fieldId} link={defaultTokenLink(host)} />
      <p id={`${fieldId}-error`} className="fd-setup-error" role="alert">
        {form.errors.token}
      </p>
    </div>
  );
}

function BlockActions({ form }: { form: BlockForm }): ReactElement {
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
          onClick={form.removal.open}
        >
          {REMOVE_TOKEN}
        </button>
        <TokenChecked
          text={form.checked ? TOKEN_CHECKED : undefined}
          warning={form.warning}
        />
      </div>
      <Answer
        className="fd-setup-error fd-project-settings-missing"
        text={form.errors.form}
      />
    </>
  );
}

function DefaultTokenBlock(props: BlockProps): ReactElement {
  const { block } = props;
  const form = useBlockForm(props);
  return (
    <Panel heading={defaultTokenTitle(block.gitHost, block.host)}>
      <form
        className="fd-project-settings-form"
        noValidate
        aria-busy={form.checking}
        onSubmit={(event) => void form.save(event)}
      >
        <StateLine entry={block.entry} />
        <TokenField form={form} host={block.host} />
        <BlockActions form={form} />
      </form>
      <RemoveDialog host={block.host} control={form.removal} />
    </Panel>
  );
}

function TokenLeavePrompt({ typed }: { typed: boolean }): ReactElement | null {
  const blocker = useLeaveGuard(typed);
  if (blocker.state !== 'blocked') return null;
  return (
    <Dialog
      title={LEAVE_TOKEN}
      text={TOKEN_LOST}
      cancelLabel="Stay"
      onCancel={() => {
        blocker.reset();
      }}
      danger={{
        label: 'Leave',
        onClick: () => {
          blocker.proceed();
        },
      }}
    />
  );
}

export function DefaultTokensSection({
  loadDefaultTokens,
  saveDefaultToken,
  removeDefaultToken,
  onChanged,
  locked,
}: DefaultTokensSectionProps): ReactElement {
  const section = useScrolledTo();
  const tokens = useDefaultTokens(loadDefaultTokens, onChanged);
  const { typed, onTyped } = useTyped();
  return (
    <div
      className="fd-card fd-invitations fd-default-tokens"
      id={DEFAULT_TOKENS_ID}
      ref={section}
    >
      <h2 className="fd-card-heading">{DEFAULT_TOKENS}</h2>
      <p className="fd-setup-hint fd-card-hint">{DEFAULT_TOKENS_HINT}</p>
      {tokens.keyMissing && (
        <p className="fd-setup-hint fd-git-host-no-key">{NO_KEY_MESSAGE}</p>
      )}
      {tokens.unreachable ? (
        <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>
      ) : (
        tokens.blocks.map((block) => (
          <DefaultTokenBlock
            key={block.host}
            block={block}
            keyMissing={tokens.keyMissing}
            locked={locked}
            saveDefaultToken={saveDefaultToken}
            removeDefaultToken={removeDefaultToken}
            countProjects={tokens.countProjects}
            onSaved={tokens.saved}
            onRemoved={tokens.removed}
            onNoKey={tokens.noKey}
            onTyped={onTyped}
          />
        ))
      )}
      <TokenLeavePrompt typed={typed} />
    </div>
  );
}

export function DefaultTokensSlot({
  sources,
  onChanged,
  locked,
}: {
  sources: MaybeDefaultTokensSources;
  onChanged: () => void;
  locked?: boolean;
}): ReactElement | undefined {
  if (
    !allDefined<DefaultTokensSources>(sources, {
      loadDefaultTokens: true,
      saveDefaultToken: true,
      removeDefaultToken: true,
    })
  ) {
    return undefined;
  }
  return (
    <DefaultTokensSection
      loadDefaultTokens={sources.loadDefaultTokens}
      saveDefaultToken={sources.saveDefaultToken}
      removeDefaultToken={sources.removeDefaultToken}
      onChanged={onChanged}
      locked={locked}
    />
  );
}
