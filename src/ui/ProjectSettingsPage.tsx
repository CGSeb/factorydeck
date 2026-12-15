import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useRef,
  useState,
} from 'react';
import { useParams } from 'react-router';
import { PageHeader } from './components/PageHeader.tsx';
import { SkeletonSwap } from './components/Skeleton.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { SettingsSkeleton, headerSummary } from './PageSkeletons.tsx';
import { renderRouterLink } from './Layout.tsx';
import { useAnnouncedTokenRemoval } from './layout-outlet.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { useProject, withProject } from './project-param.ts';
import {
  PROJECTS_PATH,
  type SettingsContext,
  settingsContext,
} from './project-settings-context.ts';
import type { ListedProject, ProjectsView } from './projects-api.ts';
import type { ProjectSettingsPageProps } from './project-settings-sources.ts';
import {
  PROJECTS_REFUSED,
  noProject,
  projectSummary,
} from './projects-view.ts';
import { SettingsLeavePrompt, useUnsaved } from './SettingsLeavePrompt.tsx';
import { useSettings } from './project-settings-load.ts';
import { useSettingsTabRoute } from './project-settings-tab-route.ts';
import { unsavedTabs } from './project-settings-tabs.ts';
import { ProjectSettingsPanels } from './ProjectSettingsPanels.tsx';
import { settingsTabList } from './ProjectSettingsTabs.tsx';
import { useTabItem } from './tab-title.ts';
import './invitations.css';
import './projects.css';

const SETTINGS_SKELETON = <SettingsSkeleton />;

function SettingsContent({
  view,
  selected,
  slug,
  project,
  section,
}: {
  view: ProjectsView | undefined;
  selected: string | undefined;
  slug: string;
  project: ListedProject | undefined;
  section: (project: ListedProject, context: SettingsContext) => ReactElement;
}): ReactElement {
  if (view === undefined) return SETTINGS_SKELETON;
  if (view.status === 'refused') {
    return <StatusLine>{PROJECTS_REFUSED}</StatusLine>;
  }
  if (view.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  if (project === undefined) return <StatusLine>{noProject(slug)}</StatusLine>;
  return section(project, settingsContext(view, selected));
}

function SettingsHeader({
  loading,
  slug,
  project,
  selected,
  titleRef,
  tabs,
}: {
  loading: boolean;
  slug: string;
  project: ListedProject | undefined;
  selected: string | undefined;
  titleRef: RefObject<HTMLHeadingElement | null>;
  tabs: ReactNode;
}): ReactElement {
  useTabItem(project?.name);
  return (
    <PageHeader
      titleRef={titleRef}
      back={{ label: 'Projects', href: withProject(PROJECTS_PATH, selected) }}
      title={project?.name ?? slug}
      {...headerSummary(
        loading,
        project === undefined ? undefined : projectSummary(project),
      )}
      controls={tabs}
      renderLink={renderRouterLink}
    />
  );
}

export function ProjectSettingsPage({
  loadProjects,
  saveProject,
  removeToken,
  ...sources
}: ProjectSettingsPageProps): ReactElement {
  const title = useRef<HTMLHeadingElement>(null);
  const announcedRemoval = useAnnouncedTokenRemoval(removeToken);
  const { slug = '', '*': rest } = useParams();
  const selected = useProject();
  const { view, project, onSaved, reload } = useSettings(loadProjects, slug);
  const { unsaved, ...changes } = useUnsaved();
  const [generalChanged, setGeneralChanged] = useState(false);
  const route = useSettingsTabRoute(rest, slug, title);
  return (
    <div className="fd-projects-page fd-project-settings-page">
      <SettingsHeader
        loading={view === undefined}
        slug={slug}
        project={project}
        selected={selected}
        titleRef={title}
        tabs={settingsTabList(
          view,
          project,
          route,
          unsavedTabs(unsaved, generalChanged),
        )}
      />
      <SkeletonSwap ready={view !== undefined} skeleton={SETTINGS_SKELETON}>
        <SettingsContent
          view={view}
          selected={selected}
          slug={slug}
          project={project}
          section={(shown, context) => (
            <ProjectSettingsPanels
              project={shown}
              context={{ ...context, onReload: reload }}
              sources={{ ...sources, removeToken: announcedRemoval }}
              saveProject={saveProject}
              onSaved={onSaved}
              changes={{ ...changes, onGeneralChanged: setGeneralChanged }}
              titleRef={title}
              panels={route}
            />
          )}
        />
      </SkeletonSwap>
      <SettingsLeavePrompt unsaved={unsaved} stays={route.stays} />
    </div>
  );
}
