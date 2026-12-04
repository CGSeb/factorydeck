import { type ReactElement, type RefObject, useRef, useState } from 'react';
import { DataTable } from './components/DataTable.tsx';
import { Dialog } from './components/Dialog.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { formatAgo, formatDateTime } from './format.ts';
import type { WriteClipboard } from './frictions-api.ts';
import { NewTokenDialog } from './NewTokenDialog.tsx';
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
  NEVER,
  NEW_TOKEN,
  NO_TOKEN,
  REVOKE,
  REVOKING,
  TOKENS_TITLE,
  revokeText,
  revokeTitle,
} from './runner-tokens-view.ts';
import { useRemove, useRowButtonFocus } from './runners-state.ts';
import './invitations.css';
import './runners.css';

const LOADING = 'Loading…';

export interface RunnerTokensSources {
  loadTokens: LoadRunnerTokens;
  createToken: CreateRunnerToken;
  revokeToken: RevokeRunnerToken;
}

export interface RunnerTokensSectionProps extends RunnerTokensSources {
  refreshSeconds: number;
  origin: string;
  copy: WriteClipboard;
  now: Date;
  page: RefObject<HTMLElement | null>;
  onChanged: () => void;
}

function TimeCell({ at, now }: { at: string | null; now: Date }): ReactElement {
  if (at === null) return <td>{NEVER}</td>;
  return (
    <td>
      <time dateTime={at} title={formatDateTime(at)}>
        {formatAgo(at, now)}
      </time>
    </td>
  );
}

function TokensTable({
  tokens,
  now,
  onRevoke,
}: {
  tokens: readonly RunnerTokenItem[];
  now: Date;
  onRevoke: (token: RunnerTokenItem) => void;
}): ReactElement {
  return (
    <DataTable label={TOKENS_TITLE}>
      <table className="fd-runners-table" aria-label={TOKENS_TITLE}>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Created by</th>
            <th scope="col">Created</th>
            <th scope="col">Last used</th>
            <th scope="col" className="fd-num">
              Runners online
            </th>
            <th scope="col">
              <span className="fd-visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {tokens.map((token) => (
            <tr key={token.id}>
              <th scope="row">{token.name}</th>
              <td>{token.createdBy.name}</td>
              <TimeCell at={token.createdAt} now={now} />
              <TimeCell at={token.lastUsedAt} now={now} />
              <td className="fd-num">{String(token.runners)}</td>
              <td className="fd-invitation-actions">
                <button
                  type="button"
                  className="fd-control fd-invitation-button"
                  aria-label={`${REVOKE} ${token.name}`}
                  onClick={() => {
                    onRevoke(token);
                  }}
                >
                  {REVOKE}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </DataTable>
  );
}

function stayOpen(): void {}

function RevokeDialog({
  token,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  token: RunnerTokenItem;
  busy: boolean;
  error: string | undefined;
  onCancel: () => void;
  onConfirm: () => void;
}): ReactElement {
  return (
    <Dialog
      title={revokeTitle(token.name)}
      text={revokeText(token.runners)}
      cancelLabel={CANCEL}
      onCancel={busy ? stayOpen : onCancel}
      danger={{
        label: busy ? REVOKING : REVOKE,
        onClick: onConfirm,
        disabled: busy,
      }}
    >
      {error === undefined ? undefined : (
        <p className="fd-dialog-message" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  );
}

function TokensContent({
  view,
  now,
  onRevoke,
}: {
  view: RunnerTokensView | undefined;
  now: Date;
  onRevoke: (token: RunnerTokenItem) => void;
}): ReactElement {
  if (view === undefined) return <StatusLine>{LOADING}</StatusLine>;
  if (view.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  if (view.status === 'forbidden' || view.tokens.length === 0) {
    return <StatusLine>{NO_TOKEN}</StatusLine>;
  }
  return <TokensTable tokens={view.tokens} now={now} onRevoke={onRevoke} />;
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

export function RunnerTokensSection({
  loadTokens,
  createToken,
  revokeToken,
  refreshSeconds,
  origin,
  copy,
  now,
  page,
  onChanged,
}: RunnerTokensSectionProps): ReactElement {
  const section = useRef<HTMLDivElement>(null);
  const [creating, setCreating] = useState(false);
  const { view, removed, reload } = useRunnerTokens(loadTokens, refreshSeconds);
  const tokens = view?.status === 'ok' ? view.tokens : [];
  const { confirming, shown, ask, cancel, confirm } = useTokenRevoke(
    revokeToken,
    tokens,
    removed,
    { page, section, onChanged },
  );
  return (
    <>
      {view?.status !== 'forbidden' && (
        <div ref={section} className="fd-runner-tokens">
          <TokensHead
            onNew={() => {
              setCreating(true);
            }}
          />
          <TokensContent view={view} now={now} onRevoke={ask} />
          {shown !== undefined && confirming !== undefined && (
            <RevokeDialog
              token={shown}
              busy={confirming.busy}
              error={confirming.error}
              onCancel={cancel}
              onConfirm={confirm}
            />
          )}
        </div>
      )}
      {creating && (
        <NewTokenDialog
          create={createToken}
          onCreated={() => {
            reload();
            onChanged();
          }}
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
