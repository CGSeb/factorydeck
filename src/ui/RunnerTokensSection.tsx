import { type ReactElement, type RefObject, useRef, useState } from 'react';
import { Dialog } from './components/Dialog.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import type { WriteClipboard } from './frictions-api.ts';
import { NewTokenDialog } from './NewTokenDialog.tsx';
import type { LoadTeamProjects, SaveProjects } from './runner-projects-api.ts';
import { type EditToken, TokensTable } from './RunnerTokensTable.tsx';
import { TokenProjectsDialog } from './TokenProjectsDialog.tsx';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import type {
  CreateRunnerToken,
  LoadRunnerTokens,
  RevokeRunnerToken,
  RunnerTokenItem,
  RunnerTokensView,
} from './runner-tokens-api.ts';
import { useRunnerTokens } from './runner-tokens-state.ts';
import {
  CANCEL,
  NEW_TOKEN,
  NO_TOKEN,
  REVOKE,
  REVOKING,
  TOKENS_TITLE,
  revokeText,
  revokeTitle,
} from './runner-tokens-view.ts';
import {
  type Confirming,
  useEditing,
  useRemove,
  useRowButtonFocus,
} from './runners-state.ts';
import { Answer } from './components/Answer.tsx';
import './invitations.css';
import './runners.css';

const LOADING = 'Loading…';

export interface RunnerTokensSources {
  loadTokens: LoadRunnerTokens;
  createToken: CreateRunnerToken;
  revokeToken: RevokeRunnerToken;
  loadProjects: LoadTeamProjects;
  saveTokenProjects: SaveProjects;
  saveRunnerProjects: SaveProjects;
}

export interface RunnerTokensSectionProps extends RunnerTokensSources {
  refreshSeconds: number;
  origin: string;
  copy: WriteClipboard;
  now: Date;
  page: RefObject<HTMLElement | null>;
  onChanged: () => void;
  outside?: number;
}

function stayOpen(): void {}

function RevokeDialog({
  token,
  confirming,
  onCancel,
  onConfirm,
}: {
  token: RunnerTokenItem | undefined;
  confirming: Confirming<RunnerTokenItem> | undefined;
  onCancel: () => void;
  onConfirm: () => void;
}): ReactElement | null {
  if (token === undefined || confirming === undefined) return null;
  const { busy, error } = confirming;
  return (
    <Dialog
      title={revokeTitle(token.name)}
      text={revokeText(token.runners)}
      cancelLabel={CANCEL}
      onCancel={busy ? stayOpen : onCancel}
      danger={{
        label: REVOKE,
        waitingLabel: REVOKING,
        waiting: busy,
        onClick: onConfirm,
        disabled: busy,
      }}
    >
      {error === undefined ? undefined : (
        <Answer className="fd-dialog-message" text={error} />
      )}
    </Dialog>
  );
}

function TokensContent({
  view,
  now,
  onRevoke,
  onEdit,
}: {
  view: RunnerTokensView | undefined;
  now: Date;
  onRevoke: (token: RunnerTokenItem) => void;
  onEdit: EditToken;
}): ReactElement {
  if (view === undefined) return <StatusLine>{LOADING}</StatusLine>;
  if (view.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  if (view.status === 'forbidden' || view.tokens.length === 0) {
    return <StatusLine>{NO_TOKEN}</StatusLine>;
  }
  return (
    <TokensTable
      tokens={view.tokens}
      now={now}
      onRevoke={onRevoke}
      onEdit={onEdit}
    />
  );
}

function TokensHead({ onNew }: { onNew: () => void }): ReactElement {
  return (
    <div className="fd-runner-tokens-head">
      <h2 className="fd-invitations-title">{TOKENS_TITLE}</h2>
      <button
        type="button"
        className="fd-control fd-invite-button"
        onClick={onNew}
      >
        {NEW_TOKEN}
      </button>
    </div>
  );
}

function useTokenRevoke(
  revokeToken: RevokeRunnerToken,
  tokens: readonly RunnerTokenItem[],
  removed: (id: number) => void,
  rows: {
    page: RefObject<HTMLElement | null>;
    section: RefObject<HTMLElement | null>;
    onChanged: () => void;
  },
): ReturnType<typeof useRemove<RunnerTokenItem>> & {
  shown: RunnerTokenItem | undefined;
} {
  const focusRow = useRowButtonFocus(rows.page, rows.section);
  const revoke = useRemove<RunnerTokenItem>(revokeToken, (token) => {
    focusRow(
      Math.max(
        0,
        tokens.findIndex(({ id }) => id === token.id),
      ),
    );
    removed(token.id);
    rows.onChanged();
  });
  const item = revoke.confirming?.item;
  const shown =
    item === undefined
      ? undefined
      : (tokens.find(({ id }) => id === item.id) ?? item);
  return { ...revoke, shown };
}

function TokensBlock({
  view,
  now,
  section,
  onNew,
  onRevoke,
  onEdit,
}: {
  view: RunnerTokensView | undefined;
  now: Date;
  section: RefObject<HTMLDivElement | null>;
  onNew: () => void;
  onRevoke: (token: RunnerTokenItem) => void;
  onEdit: EditToken;
}): ReactElement | null {
  if (view?.status === 'forbidden') return null;
  return (
    <div ref={section} className="fd-panel fd-runner-tokens">
      <TokensHead onNew={onNew} />
      <TokensContent
        view={view}
        now={now}
        onRevoke={onRevoke}
        onEdit={onEdit}
      />
    </div>
  );
}

function useTokensSection({
  loadTokens,
  revokeToken,
  refreshSeconds,
  page,
  onChanged,
  outside = 0,
}: Pick<
  RunnerTokensSectionProps,
  | 'loadTokens'
  | 'revokeToken'
  | 'refreshSeconds'
  | 'page'
  | 'onChanged'
  | 'outside'
>): {
  section: RefObject<HTMLDivElement | null>;
  view: RunnerTokensView | undefined;
  revoke: ReturnType<typeof useTokenRevoke>;
  editing: ReturnType<typeof useEditing<RunnerTokenItem>>;
  refresh: () => void;
} {
  const section = useRef<HTMLDivElement>(null);
  const { view, tokens, removed, reload } = useRunnerTokens(
    loadTokens,
    refreshSeconds,
    outside,
  );
  const editing = useEditing<RunnerTokenItem>(useRowButtonFocus(page, section));
  const revoke = useTokenRevoke(revokeToken, tokens, removed, {
    page,
    section,
    onChanged,
  });
  const refresh = (): void => {
    reload();
    onChanged();
  };
  return { section, view, revoke, editing, refresh };
}

export function RunnerTokensSection(
  props: RunnerTokensSectionProps,
): ReactElement {
  const { createToken, loadProjects, saveTokenProjects, origin, copy, now } =
    props;
  const [creating, setCreating] = useState(false);
  const { section, view, revoke, editing, refresh } = useTokensSection(props);
  const { confirming, shown, ask, cancel, confirm } = revoke;
  return (
    <>
      <TokensBlock
        view={view}
        now={now}
        section={section}
        onNew={() => {
          setCreating(true);
        }}
        onRevoke={ask}
        onEdit={editing.edit}
      />
      <RevokeDialog
        token={shown}
        confirming={confirming}
        onCancel={cancel}
        onConfirm={confirm}
      />
      {editing.editing !== undefined && (
        <TokenProjectsDialog
          token={editing.editing.item}
          load={loadProjects}
          save={saveTokenProjects}
          onSaved={() => {
            refresh();
            editing.close();
          }}
          onGone={refresh}
          onClose={editing.close}
        />
      )}
      {creating && (
        <NewTokenDialog
          create={createToken}
          loadProjects={loadProjects}
          onCreated={refresh}
          onClose={() => {
            setCreating(false);
          }}
          origin={origin}
          copy={copy}
        />
      )}
    </>
  );
}
