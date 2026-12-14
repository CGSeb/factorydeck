import { type ReactElement, useCallback, useState } from 'react';
import { AddProjectDialog } from './AddProjectDialog.tsx';
import type { MaybeDefaultTokensSources } from './DefaultTokensSection.tsx';
import type { MaybeGithubAppSources } from './GithubAppSection.tsx';
import type { SubmitManifest } from './github-app-state.ts';
import { useGithubAppReturn } from './github-app-return.ts';
import { StatusLine } from './components/StatusLine.tsx';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { ProjectsTable } from './ProjectsTable.tsx';
import {
  type AppSources,
  ListSections,
  ProjectsHeader,
} from './ProjectsPageSections.tsx';
import type {
  AddProject,
  LoadProjects,
  RemoveProject,
  TeamProject,
} from './projects-api.ts';
import {
  NO_PROJECT,
  PROJECTS_REFUSED,
  projectRowKey,
  removeMessage,
  removeText,
} from './projects-view.ts';
import {
  RowMotionContext,
  useLeavingHold,
  useRowMotionStore,
} from './components/row-motion.ts';
import { SkeletonSwap } from './components/Skeleton.tsx';
import { TableCardSkeleton } from './PageSkeletons.tsx';
import {
  type ProjectRow,
  useFocusedRemoval,
  type useRemoval,
} from './project-removal.ts';
import { RemoveDialog } from './components/RemoveDialog.tsx';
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
  locked: boolean;
  onRemove: ((project: ProjectRow) => void) | undefined;
}

function ProjectsContent(props: ProjectsContentProps): ReactElement {
  return (
    <SkeletonSwap ready={props.view !== undefined} skeleton={PROJECTS_SKELETON}>
      <ProjectsState {...props} />
    </SkeletonSwap>
  );
}

function ProjectsState({
  view,
  locked,
  onRemove,
}: ProjectsContentProps): ReactElement {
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
      <ProjectsTable
        projects={view.projects}
        onRemove={onRemove}
        locked={locked}
      />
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
    <RemoveDialog
      title={`Remove ${current.project.name}?`}
      text={removeText(current.sessions)}
      removing={current.state === 'removing'}
      message={removeMessage(current.state, current.project.name)}
      onCancel={removal.close}
      onConfirm={() => void removal.confirm(current)}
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

function shownProjects(view: ListView | undefined): readonly ProjectRow[] {
  return view?.status === 'ok' ? view.projects : [];
}

function afterRemoval(
  removed: (project: TeamProject) => void,
  onRemoved: ((slug: string) => void) | undefined,
): (project: TeamProject) => void {
  return (project) => {
    removed(project);
    onRemoved?.(project.slug);
  };
}

function afterTokens(
  reload: () => void,
  onTokensChanged: (() => void) | undefined,
): () => void {
  return () => {
    reload();
    onTokensChanged?.();
  };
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
  const { view, unreachable, added, removed, reload } =
    useProjects(loadProjects);
  const { app, tokenSources } = usePageSources(sources);
  const { removal, focus } = useFocusedRemoval(
    loadProjects,
    removeProject,
    shownProjects(view),
    afterRemoval(removed, onRemoved),
  );
  const now = useNow(fixedNow);
  const { adding, setAdding, close } = useAdding();
  const onAdd = addProject && setAdding;
  return (
    <div className="fd-projects-page">
      <ProjectsHeader
        view={view}
        unreachable={unreachable}
        focus={focus}
        onAdd={onAdd && (() => onAdd(''))}
      />
      <ProjectsContent
        view={view}
        locked={unreachable}
        onRemove={removal.open}
      />
      {view?.status === 'ok' && (
        <ListSections
          view={view}
          tokenSources={tokenSources}
          app={app}
          onTokensChanged={afterTokens(reload, onTokensChanged)}
          now={now}
          onAdd={onAdd}
          locked={unreachable}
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
