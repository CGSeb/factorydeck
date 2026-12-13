import type { ReactElement } from 'react';
import {
  DefaultTokensSlot,
  type MaybeDefaultTokensSources,
} from './DefaultTokensSection.tsx';
import {
  GithubAppSlot,
  type MaybeGithubAppSources,
} from './GithubAppSection.tsx';
import type { SubmitManifest } from './github-app-state.ts';
import type { GithubAppReturn } from './github-app-return.ts';
import { ADD_PROJECT_TITLE } from './AddProjectDialog.tsx';
import { PageHeader } from './components/PageHeader.tsx';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { headerSummary } from './PageSkeletons.tsx';
import { type ListView } from './use-projects.ts';
import { addRemoteValue, projectsSummary } from './projects-view.ts';
import { type RemovalFocus, useTitleFocusWhen } from './removal-focus.ts';
import { RemotesNotAdded } from './RemotesNotAdded.tsx';
import './invitations.css';
import './projects.css';

export interface AppSources {
  sources: MaybeGithubAppSources;
  submitManifest: SubmitManifest | undefined;
  back: GithubAppReturn;
}

export function ListSections({
  view,
  tokenSources,
  app,
  onTokensChanged,
  now,
  onAdd,
  locked,
}: {
  view: Extract<ListView, { status: 'ok' }>;
  tokenSources: MaybeDefaultTokensSources;
  app: AppSources;
  onTokensChanged: () => void;
  now: Date;
  onAdd: ((initialRemote: string) => void) | undefined;
  locked: boolean;
}): ReactElement {
  return (
    <>
      <DefaultTokensSlot
        sources={tokenSources}
        onChanged={onTokensChanged}
        locked={locked}
      />
      <GithubAppSlot
        sources={app.sources}
        returned={app.back.returned}
        onDismissReturn={app.back.dismiss}
        scrollOnce={app.back.scrollOnce}
        onChanged={onTokensChanged}
        submitManifest={app.submitManifest}
        locked={locked}
      />
      <RemotesNotAdded
        pendingRemotes={view.pendingRemotes}
        noRemote={view.noRemote}
        now={now}
        disabled={locked}
        onAdd={
          onAdd &&
          ((remote) => {
            onAdd(addRemoteValue(remote));
          })
        }
      />
    </>
  );
}

function summaryOf(
  view: Extract<ListView, { status: 'ok' }>,
  unreachable: boolean,
): ReactElement {
  return (
    <>
      {!unreachable &&
        projectsSummary(view.projects, view.pendingRemotes.length)}
      <span role="status">{unreachable ? UNREACHABLE_MESSAGE : null}</span>
    </>
  );
}

export function ProjectsHeader({
  view,
  unreachable,
  focus,
  onAdd,
}: {
  view: ListView | undefined;
  unreachable: boolean;
  focus: RemovalFocus;
  onAdd: (() => void) | undefined;
}): ReactElement {
  useTitleFocusWhen(unreachable, focus);
  return (
    <PageHeader
      title="Projects"
      titleRef={focus.title}
      {...headerSummary(
        view === undefined,
        view?.status === 'ok' ? summaryOf(view, unreachable) : undefined,
      )}
      {...(onAdd !== undefined && view?.status === 'ok'
        ? {
            slot: (
              <button
                ref={focus.addButton}
                type="button"
                className="fd-control fd-invite-button"
                disabled={unreachable}
                onClick={onAdd}
              >
                {ADD_PROJECT_TITLE}
              </button>
            ),
          }
        : {})}
    />
  );
}
