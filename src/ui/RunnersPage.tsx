import { type ReactElement, useId, useRef } from 'react';
import { Route } from 'react-router';
import { Dialog } from './components/Dialog.tsx';
import { PageHeader } from './components/PageHeader.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { CopyBlock } from './CliInstallGuide.tsx';
import { loginCommand } from './cli-connections-view.ts';
import { type WriteClipboard, writeClipboard } from './frictions-api.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import type {
  LoadRunners,
  RemoveRunner,
  RunnerItem,
  RunnersView,
} from './runners-api.ts';
import {
  NO_RUNNER,
  REMOVE,
  REMOVE_TEXT,
  REMOVING,
  RUNNERS_TITLE,
  START_ONE,
  removeTitle,
  runnerStartCommand,
  runnersSummary,
} from './runners-view.ts';
import { RunnersTable } from './RunnersTable.tsx';
import { useRemove, useRowButtonFocus, useRunners } from './runners-state.ts';
import { useNow } from './use-now.ts';
import './invitations.css';
import './cli-connections.css';
import './runners.css';

export interface RunnersPageProps {
  loadRunners: LoadRunners;
  removeRunner: RemoveRunner;
  manager?: boolean | undefined;
  origin?: string | undefined;
  copy?: WriteClipboard | undefined;
  now?: Date | undefined;
}

const LOADING = 'Loading…';

function NoRunner({
  origin,
  copy,
}: {
  origin: string;
  copy: WriteClipboard;
}): ReactElement {
  const title = useId();
  return (
    <section
      className="fd-panel fd-cli-guide fd-runners-empty"
      aria-labelledby={title}
    >
      <h2 id={title} className="fd-cli-guide-title">
        {NO_RUNNER}
      </h2>
      <p>{START_ONE}</p>
      <CopyBlock text={loginCommand(origin)} copy={copy} />
      <CopyBlock text={runnerStartCommand(origin)} copy={copy} />
    </section>
  );
}

function stayOpen(): void {}

function RemoveDialog({
  name,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  name: string;
  busy: boolean;
  error: string | undefined;
  onCancel: () => void;
  onConfirm: () => void;
}): ReactElement {
  return (
    <Dialog
      title={removeTitle(name)}
      text={REMOVE_TEXT}
      cancelLabel="Cancel"
      onCancel={busy ? stayOpen : onCancel}
      danger={{
        label: busy ? REMOVING : REMOVE,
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

function RunnersContent({
  view,
  origin,
  copy,
  now,
  manager,
  onRemove,
}: {
  view: RunnersView | undefined;
  origin: string;
  copy: WriteClipboard;
  now: Date;
  manager: boolean;
  onRemove: (runner: RunnerItem) => void;
}): ReactElement {
  if (view === undefined) return <StatusLine>{LOADING}</StatusLine>;
  if (view.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  if (view.runners.length === 0)
    return <NoRunner origin={origin} copy={copy} />;
  return (
    <RunnersTable
      runners={view.runners}
      now={now}
      manager={manager}
      onRemove={onRemove}
    />
  );
}

export function RunnersPage({
  loadRunners,
  removeRunner,
  manager = false,
  origin = window.location.origin,
  copy = writeClipboard,
  now: fixedNow,
}: RunnersPageProps): ReactElement {
  const now = useNow(fixedNow);
  const page = useRef<HTMLDivElement>(null);
  const focusRow = useRowButtonFocus(page);
  const { view, removed } = useRunners(loadRunners);
  const { confirming, ask, cancel, confirm } = useRemove(
    removeRunner,
    (runner) => {
      const rows = view?.status === 'ok' ? view.runners : [];
      focusRow(
        Math.max(
          0,
          rows.findIndex(({ id }) => id === runner.id),
        ),
      );
      removed(runner.id);
    },
  );
  return (
    <div ref={page} className="fd-runners-page" tabIndex={-1}>
      <PageHeader
        title={RUNNERS_TITLE}
        {...(view?.status === 'ok'
          ? { summary: runnersSummary(view.runners) }
          : {})}
        pending={view === undefined}
      />
      <RunnersContent
        view={view}
        origin={origin}
        copy={copy}
        now={now}
        manager={manager}
        onRemove={ask}
      />
      {confirming !== undefined && (
        <RemoveDialog
          name={confirming.runner.name}
          busy={confirming.busy}
          error={confirming.error}
          onCancel={cancel}
          onConfirm={confirm}
        />
      )}
    </div>
  );
}

export interface RunnersSources {
  loadRunners?: LoadRunners | undefined;
  removeRunner?: RemoveRunner | undefined;
}

export function runnersRoute({
  loadRunners,
  removeRunner,
  team,
}: RunnersSources & { team: boolean }): ReactElement | undefined {
  if (loadRunners === undefined || removeRunner === undefined) {
    return undefined;
  }
  return (
    <Route
      path="runners"
      element={
        <RunnersPage
          loadRunners={loadRunners}
          removeRunner={removeRunner}
          manager={team}
        />
      }
    />
  );
}
