import { type ReactElement, useCallback, useState } from 'react';
import { AddProjectDialog, ADD_PROJECT_TITLE } from './AddProjectDialog.tsx';
import {
  DefaultTokensSlot,
  type MaybeDefaultTokensSources,
} from './DefaultTokensSection.tsx';
import {
  GithubAppSlot,
  type MaybeGithubAppSources,
} from './GithubAppSection.tsx';
import type { SubmitManifest } from './github-app-state.ts';
import {
  type GithubAppReturn,
  useGithubAppReturn,
} from './github-app-return.ts';
import { PageHeader } from './components/PageHeader.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { ProjectsTable } from './ProjectsTable.tsx';
import type {
  AddProject,
  LoadProjects,
  RemoveProject,
} from './projects-api.ts';
import {
  NO_PROJECT,
  PROJECTS_REFUSED,
  addRemoteValue,
  projectRowKey,
  projectsSummary,
} from './projects-view.ts';
import {
  RowMotionContext,
  useLeavingHold,
  useRowMotionStore,
} from './components/row-motion.ts';
import { SkeletonSwap } from './components/Skeleton.tsx';
import { TableCardSkeleton, headerSummary } from './PageSkeletons.tsx';
import {
  type ProjectRow,
  useFocusedRemoval,
  type useRemoval,
} from './project-removal.ts';
import type { RemovalFocus } from './removal-focus.ts';
import { RemoveProjectDialog } from './RemoveProjectDialog.tsx';
import { RemotesNotAdded } from './RemotesNotAdded.tsx';
import { type ListView, useProjects } from './use-projects.ts';
import { useNow } from './use-now.ts';
import { PROJECTS_TABLE } from './table-layouts.ts';
import './invitations.css';
import './projects.css';

export interface ProjectsPageProps
  extends MaybeDefaultTokensSources, MaybeGithubAppSources {
  submitManifest?: SubmitManifest | undefined;
  loadProjects: LoadProjects;
  addProject?: AddProject | undefined;
  removeProject?: RemoveProject | undefined;
  onRemoved?: ((slug: string) => void) | undefined;
  onTokensChanged?: (() => void) | undefined;
  now?: Date | undefined;
}

const PROJECTS_SKELETON = <TableCardSkeleton layout={PROJECTS_TABLE} />;

interface ProjectsContentProps {
  view: ListView | undefined;
  onRemove: ((project: ProjectRow) => void) | undefined;
}

function ProjectsContent(props: ProjectsContentProps): ReactElement {
  return (
    <SkeletonSwap ready={props.view !== undefined} skeleton={PROJECTS_SKELETON}>
      <ProjectsState {...props} />
    </SkeletonSwap>
  );
}

function ProjectsState({ view, onRemove }: ProjectsContentProps): ReactElement {
  const holding = useLeavingHold(
    view?.status === 'ok'
      ? view.projects.map(({ id }) => projectRowKey(id))
      : [],
  );
  if (view === undefined) return PROJECTS_SKELETON;
  if (view.status === 'refused') {
    return <StatusLine>{PROJECTS_REFUSED}</StatusLine>;
  }
  if (view.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  if (view.projects.length === 0 && !holding) {
    return <StatusLine>{NO_PROJECT}</StatusLine>;
  }
  return (
    <div className="fd-card">
      <ProjectsTable projects={view.projects} onRemove={onRemove} />
    </div>
  );
}

function RemovalDialog({
  removal,
}: {
  removal: ReturnType<typeof useRemoval>;
}): ReactElement | undefined {
  const current = removal.removal;
  if (current === undefined) return undefined;
  return (
    <RemoveProjectDialog
      name={current.project.name}
      sessions={current.sessions}
      state={current.state}
      onCancel={removal.close}
      onConfirm={() => void removal.confirm(current)}
    />
  );
}

interface AppSources {
  sources: MaybeGithubAppSources;
  submitManifest: SubmitManifest | undefined;
  back: GithubAppReturn;
}

function ListSections({
  view,
  tokenSources,
  app,
  onTokensChanged,
  now,
  onAdd,
}: {
  view: Extract<ListView, { status: 'ok' }>;
  tokenSources: MaybeDefaultTokensSources;
  app: AppSources;
  onTokensChanged: () => void;
  now: Date;
  onAdd: ((initialRemote: string) => void) | undefined;
}): ReactElement {
  return (
    <>
      <DefaultTokensSlot sources={tokenSources} onChanged={onTokensChanged} />
      <GithubAppSlot
        sources={app.sources}
        returned={app.back.returned}
        onDismissReturn={app.back.dismiss}
        scrollOnce={app.back.scrollOnce}
        onChanged={onTokensChanged}
        submitManifest={app.submitManifest}
      />
      <RemotesNotAdded
        pendingRemotes={view.pendingRemotes}
        noRemote={view.noRemote}
        now={now}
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

function ProjectsHeader({
  view,
  focus,
  onAdd,
}: {
  view: ListView | undefined;
  focus: RemovalFocus;
  onAdd: (() => void) | undefined;
}): ReactElement {
  return (
    <PageHeader
      title="Projects"
      titleRef={focus.title}
      {...headerSummary(
        view === undefined,
        view?.status === 'ok'
          ? projectsSummary(view.projects, view.pendingRemotes.length)
          : undefined,
      )}
      {...(onAdd !== undefined && view?.status === 'ok'
        ? {
            slot: (
              <button
                ref={focus.addButton}
                type="button"
                className="fd-control fd-invite-button"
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

export function ProjectsPage(props: ProjectsPageProps): ReactElement {
  return (
    <RowMotionContext value={useRowMotionStore()}>
      <ProjectsPageBody {...props} />
    </RowMotionContext>
  );
}

type PageSources = MaybeDefaultTokensSources &
  MaybeGithubAppSources & { submitManifest?: SubmitManifest | undefined };

function usePageSources({
  loadGithubApp,
  startGithubApp,
  forgetGithubApp,
  submitManifest,
  ...tokenSources
}: PageSources): { app: AppSources; tokenSources: MaybeDefaultTokensSources } {
  return {
    app: {
      sources: { loadGithubApp, startGithubApp, forgetGithubApp },
      submitManifest,
      back: useGithubAppReturn(),
    },
    tokenSources,
  };
}

function useAdding(): {
  adding: string | undefined;
  setAdding: (remote: string) => void;
  close: () => void;
} {
  const [adding, setAdding] = useState<string | undefined>(undefined);
  const close = useCallback(() => {
    setAdding(undefined);
  }, []);
  return { adding, setAdding, close };
}

function ProjectsPageBody({
  loadProjects,
  addProject,
  removeProject,
  onRemoved,
  onTokensChanged,
  now: fixedNow,
  ...sources
}: ProjectsPageProps): ReactElement {
  const { view, added, removed, reload } = useProjects(loadProjects);
  const { app, tokenSources } = usePageSources(sources);
  const { removal, focus } = useFocusedRemoval(
    loadProjects,
    removeProject,
    view?.status === 'ok' ? view.projects : [],
    (project) => {
      removed(project);
      onRemoved?.(project.slug);
    },
  );
  const now = useNow(fixedNow);
  const { adding, setAdding, close } = useAdding();
  const onAdd = addProject && setAdding;
  return (
    <div className="fd-projects-page">
      <ProjectsHeader
        view={view}
        focus={focus}
        onAdd={onAdd && (() => onAdd(''))}
      />
      <ProjectsContent view={view} onRemove={removal.open} />
      {view?.status === 'ok' && (
        <ListSections
          view={view}
          tokenSources={tokenSources}
          app={app}
          onTokensChanged={() => {
            reload();
            onTokensChanged?.();
          }}
          now={now}
          onAdd={onAdd}
        />
      )}
      <RemovalDialog removal={removal} />
      {adding !== undefined && addProject !== undefined && (
        <AddProjectDialog
          addProject={addProject}
          initialRemote={adding}
          onAdded={(project) => {
            added(project);
            close();
          }}
          onClose={close}
        />
      )}
    </div>
  );
}
