import { type ReactElement, useEffect, useState } from 'react';
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router';
import type {
  CollectionFailure,
  CollectionResponse,
  MissingToken,
} from '../git-host/types.ts';
import type { ProjectOption } from '../projects/label.ts';
import type { FactoryResponse } from '../projects/types.ts';
import type { RenderLink } from './components/link.ts';
import { ProjectPill } from './components/ProjectPill.tsx';
import {
  RefreshControl,
  collectionText,
} from './components/RefreshControl.tsx';
import {
  type AccountView,
  Sidebar,
  type SidebarAccount,
  type SidebarProject,
  type SidebarRefresh,
} from './components/Sidebar.tsx';
import { useBugTickets } from './bug-tickets-state.ts';
import type { LoadFactory } from './factory-api.ts';
import { FactoryBanner } from './FactoryBanner.tsx';
import { RETRY_SECONDS, useFactoryStatus } from './use-factory-status.ts';
import { opensUnderWelcome } from './welcome-routes.ts';
import type { LoadCollection, RefreshCollection } from './git-host-api.ts';
import { projectOf, projectTarget, withProject } from './project-param.ts';
import type { LayoutOutletContext } from './layout-outlet.ts';
import { hasBugTickets, managerLinks, sectionLinks } from './section-links.ts';
import { projectLabel } from './ProjectSelect.tsx';
import {
  forgetStoredProject,
  storeProject,
  useStaleProjectDropped,
} from './selection-store.ts';
import { type LoadSidebar, useSidebarCounts } from './sidebar-api.ts';
import { TabItemContext, useLayoutTabTitle } from './tab-title.ts';
import { WelcomePanel, type WelcomePanelProps } from './WelcomePanel.tsx';
import './styles.css';
import './shell.css';

const UNKNOWN_VIEWER: AccountView = { status: 'unavailable' };

export interface LayoutProps {
  loadFactory: LoadFactory;
  loadCollection: LoadCollection;
  refreshCollection: RefreshCollection;
  loadSidebar?: LoadSidebar | undefined;
  account?: SidebarAccount | undefined;
  team?: boolean | undefined;
  viewer?: AccountView | undefined;
}

function useCollection(
  loadCollection: LoadCollection,
  refreshCollection: RefreshCollection,
  onRefreshed: () => void,
): {
  status: CollectionResponse | undefined;
  refreshing: boolean;
  refresh: () => void;
  reread: () => void;
} {
  const [status, setStatus] = useState<CollectionResponse>();
  const [rereads, setRereads] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function poll(): Promise<void> {
      const next = await loadCollection();
      if (!active) return;
      if (next !== undefined) setStatus(next);
      timer = setTimeout(
        () => void poll(),
        (next?.refreshSeconds ?? RETRY_SECONDS) * 1000,
      );
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadCollection, rereads]);

  async function run(): Promise<void> {
    setRefreshing(true);
    const next = await refreshCollection();
    if (next !== undefined) setStatus(next);
    setRefreshing(false);
    onRefreshed();
  }

  return {
    status,
    refreshing,
    refresh: () => void run(),
    reread: () => {
      setRereads((count) => count + 1);
    },
  };
}

function okOrUndefined(
  response: CollectionResponse | undefined,
): Extract<CollectionResponse, { status: 'ok' }> | undefined {
  return response?.status === 'ok' ? response : undefined;
}

export const renderRouterLink: RenderLink = ({ href, ...props }) => (
  <Link to={href} {...props} />
);

interface BannerLines {
  failures: CollectionFailure[];
  missingTokens: MissingToken[];
}

function bannerLines(
  collected: Extract<CollectionResponse, { status: 'ok' }> | undefined,
): BannerLines {
  return {
    failures: collected?.failures ?? [],
    missingTokens: collected?.missingTokens ?? [],
  };
}

function hasLines(banner: BannerLines): boolean {
  return Object.values(banner).some((lines: unknown[]) => lines.length > 0);
}

function viewOf(
  status: FactoryResponse | undefined,
  collection: CollectionResponse | undefined,
): {
  collectedAt: string | null | undefined;
  banner: BannerLines;
  projects: ProjectOption[];
  welcome: boolean;
  pendingRemoteCount: number;
} {
  const factory = status?.status === 'ok' ? status : undefined;
  const collected = okOrUndefined(collection);
  return {
    collectedAt: collected?.collectedAt,
    banner: bannerLines(collected),
    projects: factory?.projects ?? [],
    welcome: factory?.hasSessions === false,
    pendingRemoteCount: factory?.pendingRemoteCount ?? 0,
  };
}

function useProjectChoice(
  forget: (slug: string) => void,
  refetch: () => void,
  tokenRemoved: () => void,
): {
  project: string | undefined;
  choose: (next: string | undefined) => void;
  outlet: LayoutOutletContext;
} {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const project = projectOf(searchParams);
  return {
    project,
    choose: (next) => {
      storeProject(next);
      void navigate(projectTarget(location, next));
    },
    outlet: {
      projectAdded: refetch,
      tokenRemoved,
      projectRemoved: (slug) => {
        if (project === slug) {
          void navigate(projectTarget(location, undefined), { replace: true });
        }
        forgetStoredProject(slug);
        forget(slug);
      },
    },
  };
}

function projectSlot(
  project: string | undefined,
  projects: ProjectOption[],
  choose: (next: string | undefined) => void,
): SidebarProject {
  return {
    label: projectLabel(project, projects),
    render: (control) => (
      <ProjectPill
        value={project}
        projects={projects}
        onChange={choose}
        {...control}
      />
    ),
  };
}

function refreshSlot(
  collectedAt: string | null | undefined,
  collection: { refreshing: boolean; refresh: () => void },
): SidebarRefresh {
  const now = new Date();
  return {
    tip: collectionText(collectedAt, now) ?? 'Refresh',
    render: (compact) => (
      <RefreshControl
        collectedAt={collectedAt}
        now={now}
        refreshing={collection.refreshing}
        onRefresh={collection.refresh}
        compact={compact}
      />
    ),
  };
}

function welcomeProps(
  viewer: AccountView,
  { projects, pendingRemoteCount }: ReturnType<typeof viewOf>,
  project: string | undefined,
): WelcomePanelProps {
  return {
    viewer,
    hasProject: projects.length > 0,
    pendingRemoteCount,
    projectsHref: withProject('/projects', project),
  };
}

function LayoutMain({
  welcome,
  page,
}: {
  welcome: WelcomePanelProps | undefined;
  page: ReactElement;
}): ReactElement {
  const shown = welcome === undefined ? '' : ' fd-main-welcome';
  const { pathname } = useLocation();
  const reportTabItem = useLayoutTabTitle(pathname, welcome !== undefined);
  return (
    <main className={`fd-column fd-main${shown}`}>
      {welcome === undefined ? (
        <TabItemContext value={reportTabItem}>{page}</TabItemContext>
      ) : (
        <WelcomePanel {...welcome} />
      )}
    </main>
  );
}

export function Layout({
  loadFactory,
  loadCollection,
  refreshCollection,
  loadSidebar,
  account,
  team = false,
  viewer = UNKNOWN_VIEWER,
}: LayoutProps): ReactElement {
  const { status, forget, refetch, reload, version, loads } =
    useFactoryStatus(loadFactory);
  const collection = useCollection(loadCollection, refreshCollection, reload);
  const { project, choose, outlet } = useProjectChoice(
    forget,
    refetch,
    collection.reread,
  );
  useStaleProjectDropped(status, project);
  const counts = useSidebarCounts(
    loadSidebar,
    project,
    status?.refreshSeconds ?? RETRY_SECONDS,
    version + loads,
  );
  const bugTickets = useBugTickets(status);
  const view = viewOf(status, collection.status);
  const { collectedAt, banner, projects, welcome } = view;
  const { pathname } = useLocation();
  const welcomed = welcome && !opensUnderWelcome(pathname);
  return (
    <div className="fd-shell">
      <Sidebar
        links={[
          ...sectionLinks(
            pathname,
            project,
            hasBugTickets(bugTickets, project),
            counts,
          ),
          ...managerLinks(team, pathname, project),
        ]}
        renderLink={renderRouterLink}
        project={welcome ? undefined : projectSlot(project, projects, choose)}
        refresh={refreshSlot(collectedAt, collection)}
        account={account}
      />
      <div className="fd-shell-content">
        {hasLines(banner) && (
          <FactoryBanner {...banner} renderLink={renderRouterLink} />
        )}
        <LayoutMain
          welcome={welcomed ? welcomeProps(viewer, view, project) : undefined}
          page={<Outlet key={version} context={{ ...outlet, projects }} />}
        />
      </div>
    </div>
  );
}
