import { type ReactElement, type RefObject, useId, useRef } from 'react';
import { Route } from 'react-router';
import {
  RunnerProjectsEditor,
  useRunnerProjectsEdit,
} from './RunnerProjectsDialog.tsx';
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
  OR_IN_DOCKER,
  RUNNER_GUIDE,
  RUNNER_GUIDE_URL,
  REMOVE,
  REMOVE_TEXT,
  REMOVING,
  RUNNERS_TITLE,
  START_ONE,
  removeTitle,
  runnerStartCommand,
  runnersSummary,
} from './runners-view.ts';
import { type EditRunnerProjects, RunnersTable } from './RunnersTable.tsx';
import {
  RunnerTokensSection,
  type RunnerTokensSources,
} from './RunnerTokensSection.tsx';
import { TOKEN_HINT } from './runner-tokens-view.ts';
import {
  type Confirming,
  useRemove,
  useRowButtonFocus,
  useRunners,
} from './runners-state.ts';
import { useNow } from './use-now.ts';
import { Answer } from './components/Answer.tsx';
import './invitations.css';
import './cli-connections.css';
import './runners.css';

export interface RunnersPageProps {
  loadRunners: LoadRunners;
  removeRunner: RemoveRunner;
  tokens?: RunnerTokensSources | undefined;
  manager?: boolean | undefined;
  origin?: string | undefined;
  copy?: WriteClipboard | undefined;
  now?: Date | undefined;
}

const LOADING = 'Loading…';

function NoRunner({
  origin,
  copy,
  manager,
}: {
  origin: string;
  copy: WriteClipboard;
  manager: boolean;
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
      <p>
        {OR_IN_DOCKER}
        <a href={RUNNER_GUIDE_URL} target="_blank" rel="noreferrer">
          {RUNNER_GUIDE}
        </a>
        .
      </p>
      {manager && <p>{TOKEN_HINT}</p>}
    </section>
  );
}

function stayOpen(): void {}

function RemoveDialog({
  confirming,
  onCancel,
  onConfirm,
}: {
  confirming: Confirming<RunnerItem> | undefined;
  onCancel: () => void;
  onConfirm: () => void;
}): ReactElement | null {
  if (confirming === undefined) return null;
  const { item, busy, error } = confirming;
  return (
    <Dialog
      title={removeTitle(item.name)}
      text={REMOVE_TEXT}
      cancelLabel="Cancel"
      onCancel={busy ? stayOpen : onCancel}
      danger={{
        label: REMOVE,
        waitingLabel: REMOVING,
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

function RunnersContent({
  view,
  origin,
  copy,
  now,
  manager,
  onRemove,
  onEditProjects,
}: {
  view: RunnersView | undefined;
  origin: string;
  copy: WriteClipboard;
  now: Date;
  manager: boolean;
  onRemove: (runner: RunnerItem) => void;
  onEditProjects: EditRunnerProjects | undefined;
}): ReactElement {
  if (view === undefined) return <StatusLine>{LOADING}</StatusLine>;
  if (view.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  if (view.runners.length === 0)
    return <NoRunner origin={origin} copy={copy} manager={manager} />;
  return (
    <RunnersTable
      runners={view.runners}
      now={now}
      manager={manager}
      onRemove={onRemove}
      onEditProjects={onEditProjects}
    />
  );
}

function useRunnerRemoval(
  removeRunner: RemoveRunner,
  view: RunnersView | undefined,
  removed: (id: number) => void,
  rows: {
    page: RefObject<HTMLElement | null>;
    table: RefObject<HTMLElement | null>;
  },
): ReturnType<typeof useRemove<RunnerItem>> {
  const focusRow = useRowButtonFocus(rows.page, rows.table);
  return useRemove<RunnerItem>(removeRunner, (runner) => {
    const rows = view?.status === 'ok' ? view.runners : [];
    focusRow(
      Math.max(
        0,
        rows.findIndex(({ id }) => id === runner.id),
      ),
    );
    removed(runner.id);
  });
}

function RunnersHeading({
  view,
}: {
  view: RunnersView | undefined;
}): ReactElement {
  return (
    <PageHeader
      title={RUNNERS_TITLE}
      {...(view?.status === 'ok'
        ? { summary: runnersSummary(view.runners) }
        : {})}
      pending={view === undefined}
    />
  );
}

export function RunnersPage({
  loadRunners,
  removeRunner,
  tokens,
  manager = false,
  origin = window.location.origin,
  copy = writeClipboard,
  now: fixedNow,
}: RunnersPageProps): ReactElement {
  const now = useNow(fixedNow);
  const page = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLDivElement>(null);
  const { view, removed, reload } = useRunners(loadRunners);
  const projects = useRunnerProjectsEdit(page, table, reload);
  const { confirming, ask, cancel, confirm } = useRunnerRemoval(
    removeRunner,
    view,
    removed,
    { page, table },
  );
  return (
    <div ref={page} className="fd-runners-page" tabIndex={-1}>
      <RunnersHeading view={view} />
      <div ref={table}>
        <RunnersContent
          view={view}
          origin={origin}
          copy={copy}
          now={now}
          manager={manager}
          onRemove={ask}
          onEditProjects={
            manager && tokens !== undefined ? projects.edit : undefined
          }
        />
      </div>
      {manager && tokens !== undefined && view !== undefined && (
        <RunnerTokensSection
          {...tokens}
          refreshSeconds={view.refreshSeconds}
          origin={origin}
          copy={copy}
          now={now}
          page={page}
          onChanged={reload}
          outside={projects.tokensVersion}
        />
      )}
      <RunnerProjectsEditor edit={projects} sources={tokens} />
      <RemoveDialog
        confirming={confirming}
        onCancel={cancel}
        onConfirm={confirm}
      />
    </div>
  );
}

export interface RunnersSources {
  loadRunners?: LoadRunners | undefined;
  removeRunner?: RemoveRunner | undefined;
  runnerTokens?: RunnerTokensSources | undefined;
}

export function runnersRoute({
  loadRunners,
  removeRunner,
  runnerTokens,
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
          tokens={runnerTokens}
          manager={team}
        />
      }
    />
  );
}
