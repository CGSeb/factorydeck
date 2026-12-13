import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  LoadProjects,
  NoRemote,
  PendingRemote,
  ProjectsView,
  TeamProject,
} from './projects-api.ts';
import { type RowMotion, RowMotionContext } from './components/row-motion.ts';
import {
  projectRowKey,
  remoteRowKey,
  withAdded,
  withoutProjects,
} from './projects-view.ts';
import type { ProjectRow } from './project-removal.ts';
import { useRefreshing } from './skills-api.ts';

export type ListView =
  | Exclude<ProjectsView, { status: 'ok' }>
  | ({ status: 'ok'; projects: readonly ProjectRow[] } & RemotesNotAddedView);

interface RemotesNotAddedView {
  pendingRemotes: readonly PendingRemote[];
  noRemote: NoRemote | null;
}

function markAdded(
  motion: RowMotion,
  view: ListView | undefined,
  project: TeamProject,
): void {
  motion.arrive(projectRowKey(project.id));
  if (view?.status !== 'ok') return;
  const kept = new Set(withoutProjects(view.pendingRemotes, [project]));
  for (const line of view.pendingRemotes) {
    if (!kept.has(line)) motion.leave(remoteRowKey(line.remote));
  }
}

type OkAnswer = Extract<ProjectsView, { status: 'ok' }>;

function useLastOk(loaded: ProjectsView | undefined): OkAnswer | undefined {
  const [lastOk, setLastOk] = useState<OkAnswer>();
  useEffect(() => {
    if (loaded?.status === 'ok') setLastOk(loaded);
    else if (loaded?.status !== 'unreachable') setLastOk(undefined);
  }, [loaded]);
  return lastOk;
}

export function useProjects(loadProjects: LoadProjects): {
  view: ListView | undefined;
  unreachable: boolean;
  added: (project: TeamProject) => void;
  removed: (project: TeamProject) => void;
  reload: () => void;
} {
  const motion = useContext(RowMotionContext);
  const [version, setVersion] = useState(0);
  const [local, setLocal] = useState<readonly TeamProject[]>([]);
  const [gone, setGone] = useState<ReadonlySet<number>>(new Set());
  const loaded = useRefreshing(
    `projects:${String(version)}`,
    loadProjects,
    'projects',
  );
  const lastOk = useLastOk(loaded);
  const kept = loaded?.status === 'unreachable' ? lastOk : undefined;
  const answer = kept ?? loaded;
  const view = useMemo((): ListView | undefined => {
    if (answer?.status !== 'ok') return answer;
    const projects = withAdded<ProjectRow>(answer.projects, local).filter(
      ({ id }) => !gone.has(id),
    );
    return {
      status: 'ok',
      projects,
      pendingRemotes: withoutProjects(answer.pendingRemotes, projects),
      noRemote: answer.noRemote,
    };
  }, [answer, local, gone]);
  const added = useCallback(
    (project: TeamProject) => {
      if (motion !== null) markAdded(motion, view, project);
      setLocal((previous) => [...previous, project]);
      setVersion((previous) => previous + 1);
    },
    [motion, view],
  );
  const removed = useCallback(
    (project: TeamProject) => {
      motion?.leave(projectRowKey(project.id));
      setGone((previous) => new Set([...previous, project.id]));
      setVersion((previous) => previous + 1);
    },
    [motion],
  );
  const reload = useCallback(() => {
    setVersion((previous) => previous + 1);
  }, []);
  return { view, unreachable: kept !== undefined, added, removed, reload };
}
