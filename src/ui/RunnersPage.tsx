import { type ReactElement, useId, useRef } from 'react';
import { Route } from 'react-router';
import {
  RunnerProjectsEditor,
  useRunnerProjectsEdit,
} from './RunnerProjectsDialog.tsx';
import { Dialog } from './components/Dialog.tsx';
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
  START_ONE,
  removeTitle,
  runnerStartCommand,
} from './runners-view.ts';
import {
  RunnersCards,
  RunnersHeading,
  shownInHeader,
} from './RunnersHeader.tsx';
import {
  RunnerTokensSection,
  type RunnerTokensSources,
} from './RunnerTokensSection.tsx';
import { TOKEN_HINT } from './runner-tokens-view.ts';
import {
  type Confirming,
  useRunnerRemoval,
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

function BelowHeader({
  view,
  origin,
  copy,
  manager,
}: {
  view: RunnersView;
  origin: string;
  copy: WriteClipboard;
  manager: boolean;
}): ReactElement {
  if (view.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  return <NoRunner origin={origin} copy={copy} manager={manager} />;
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
  const { view, leaving, removed, reload } = useRunners(loadRunners);
  const projects = useRunnerProjectsEdit(page, table, reload);
  const { confirming, ask, cancel, confirm } = useRunnerRemoval(
    removeRunner,
    view,
    removed,
    { page, table },
  );
  return (
    <div ref={page} className="fd-runners-page" tabIndex={-1}>
      <RunnersHeading view={view}>
        <div ref={table}>
          <RunnersCards
            view={view}
            now={now}
            manager={manager}
            leaving={leaving}
            onRemove={ask}
            onEditProjects={
              manager && tokens !== undefined ? projects.edit : undefined
            }
          />
        </div>
      </RunnersHeading>
      {view !== undefined && !shownInHeader(view) && (
        <div ref={table}>
          <BelowHeader {...{ view, origin, copy, manager }} />
        </div>
      )}
      {manager && tokens !== undefined && view !== undefined && (
        <RunnerTokensSection
          {...tokens}
          {...{ origin, copy, now, page }}
          refreshSeconds={view.refreshSeconds}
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
