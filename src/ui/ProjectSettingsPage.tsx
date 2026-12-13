import { type ReactElement, type RefObject, useRef, useState } from 'react';
import { useParams } from 'react-router';
import type { SaveAutomation } from './automation-api.ts';
import { AutomationSection } from './AutomationSection.tsx';
import { ProjectGeneralSection } from './ProjectGeneralSection.tsx';
import { ProjectRuleSections } from './ProjectRuleSections.tsx';
import { PageHeader } from './components/PageHeader.tsx';
import { SkeletonSwap } from './components/Skeleton.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { SettingsSkeleton, headerSummary } from './PageSkeletons.tsx';
import { GitHostSection } from './GitHostSection.tsx';
import { IssueTrackerSlot } from './IssueTrackerSection.tsx';
import type { RemoveToken, SaveToken } from './git-host-token-api.ts';
import { renderRouterLink } from './Layout.tsx';
import { useAnnouncedTokenRemoval } from './layout-outlet.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { useProject, withProject } from './project-param.ts';
import type { MaybeTrackerSources } from './project-tracker-api.ts';
import {
  PROJECTS_PATH,
  type SettingsContext,
  settingsContext,
} from './project-settings-context.ts';
import type {
  ListedProject,
  LoadProjects,
  ProjectsView,
  SaveProject,
} from './projects-api.ts';
import {
  PROJECTS_REFUSED,
  noProject,
  projectSummary,
} from './projects-view.ts';
import type { LoadRoleRules, SaveRoleRules } from './role-rules-api.ts';
import { SettingsLeavePrompt, useUnsaved } from './SettingsLeavePrompt.tsx';
import { useSettings } from './project-settings-load.ts';
import type {
  LoadWorkItemRules,
  SaveWorkItemRules,
} from './work-item-rules-api.ts';
import { useTabItem } from './tab-title.ts';
import { NotificationsSection } from './NotificationsSection.tsx';
import type { MaybeWebhookSources } from './webhooks-api.ts';
import './invitations.css';
import './projects.css';

export interface ProjectSettingsPageProps
  extends MaybeTrackerSources, MaybeWebhookSources {
  loadProjects: LoadProjects;
  saveProject: SaveProject;
  loadRoleRules?: LoadRoleRules | undefined;
  saveRoleRules?: SaveRoleRules | undefined;
  loadWorkItemRules?: LoadWorkItemRules | undefined;
  saveWorkItemRules?: SaveWorkItemRules | undefined;
  saveToken?: SaveToken | undefined;
  removeToken?: RemoveToken | undefined;
  saveAutomation?: SaveAutomation | undefined;
}

export type ProjectSettingsSections = Omit<
  ProjectSettingsPageProps,
  'loadProjects' | 'saveProject'
>;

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

type SectionChanges = Omit<
  ReturnType<typeof useUnsaved>,
  'unsaved' | 'onAutomationChanged'
>;

function LaterSections({
  project,
  gitHost,
  sources,
  onSaved,
  changes,
}: {
  project: ListedProject;
  gitHost: SettingsContext & { onReload: () => void };
  sources: Omit<ProjectSettingsSections, 'saveAutomation'>;
  onSaved: (project: ListedProject) => void;
  changes: SectionChanges;
}): ReactElement {
  const { saveToken, removeToken } = sources;
  const [trackerSaves, setTrackerSaves] = useState(0);
  return (
    <>
      <ProjectRuleSections
        project={project}
        sources={sources}
        reload={trackerSaves}
        onRulesChanged={changes.onRulesChanged}
        onWorkItemRulesChanged={changes.onWorkItemRulesChanged}
      />
      {saveToken !== undefined && removeToken !== undefined && (
        <GitHostSection
          key={`git-host-${String(project.id)}`}
          project={project}
          {...gitHost}
          saveToken={saveToken}
          removeToken={removeToken}
          onSaved={onSaved}
          onChanged={changes.onGitHostChanged}
          renderLink={renderRouterLink}
        />
      )}
      <IssueTrackerSlot
        project={project}
        refreshSeconds={gitHost.refreshSeconds}
        onTrackerSaved={() => {
          setTrackerSaves((count) => count + 1);
        }}
        sources={sources}
        onChanged={changes.onTrackerChanged}
        renderLink={renderRouterLink}
      />
    </>
  );
}

function NotificationsSlot({
  project,
  refreshSeconds,
  titleRef,
  sources: { loadWebhooks, testWebhook, removeWebhook },
}: {
  project: ListedProject;
  refreshSeconds: number;
  titleRef: RefObject<HTMLHeadingElement | null>;
  sources: MaybeWebhookSources;
}): ReactElement | undefined {
  if (
    loadWebhooks === undefined ||
    testWebhook === undefined ||
    removeWebhook === undefined
  ) {
    return undefined;
  }
  return (
    <NotificationsSection
      project={project}
      refreshSeconds={refreshSeconds}
      titleRef={titleRef}
      loadWebhooks={loadWebhooks}
      testWebhook={testWebhook}
      removeWebhook={removeWebhook}
    />
  );
}

function LastSections({
  project,
  refreshSeconds,
  titleRef,
  sources,
  onSaved,
  onAutomationChanged,
}: {
  project: ListedProject;
  refreshSeconds: number;
  titleRef: RefObject<HTMLHeadingElement | null>;
  sources: MaybeWebhookSources & {
    saveAutomation?: SaveAutomation | undefined;
  };
  onSaved: (project: ListedProject) => void;
  onAutomationChanged: (changed: boolean) => void;
}): ReactElement {
  const { saveAutomation } = sources;
  return (
    <>
      {saveAutomation !== undefined && (
        <AutomationSection
          key={`automation-${String(project.id)}`}
          project={project}
          saveAutomation={saveAutomation}
          onSaved={onSaved}
          onChanged={onAutomationChanged}
        />
      )}
      <NotificationsSlot
        key={`notifications-${String(project.id)}`}
        project={project}
        refreshSeconds={refreshSeconds}
        titleRef={titleRef}
        sources={sources}
      />
    </>
  );
}

function SettingsHeader({
  loading,
  slug,
  project,
  selected,
  titleRef,
}: {
  loading: boolean;
  slug: string;
  project: ListedProject | undefined;
  selected: string | undefined;
  titleRef: RefObject<HTMLHeadingElement | null>;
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
      renderLink={renderRouterLink}
    />
  );
}

export function ProjectSettingsPage({
  loadProjects,
  saveProject,
  removeToken,
  saveAutomation,
  ...sources
}: ProjectSettingsPageProps): ReactElement {
  const title = useRef<HTMLHeadingElement>(null);
  const announcedRemoval = useAnnouncedTokenRemoval(removeToken);
  const { slug = '' } = useParams();
  const selected = useProject();
  const { view, project, onSaved, reload } = useSettings(loadProjects, slug);
  const { unsaved, onAutomationChanged, ...changes } = useUnsaved();
  return (
    <div className="fd-projects-page fd-project-settings-page">
      <SettingsHeader
        loading={view === undefined}
        slug={slug}
        project={project}
        selected={selected}
        titleRef={title}
      />
      <SkeletonSwap ready={view !== undefined} skeleton={SETTINGS_SKELETON}>
        <SettingsContent
          view={view}
          selected={selected}
          slug={slug}
          project={project}
          section={(shown, context) => (
            <>
              <ProjectGeneralSection
                key={shown.id}
                project={shown}
                saveProject={saveProject}
                onSaved={onSaved}
              />
              <LaterSections
                key={`later-${String(shown.id)}`}
                project={shown}
                gitHost={{ ...context, onReload: reload }}
                sources={{ ...sources, removeToken: announcedRemoval }}
                onSaved={onSaved}
                changes={changes}
              />
              <LastSections
                project={shown}
                refreshSeconds={context.refreshSeconds}
                titleRef={title}
                sources={{ ...sources, saveAutomation }}
                onSaved={onSaved}
                onAutomationChanged={onAutomationChanged}
              />
            </>
          )}
        />
      </SkeletonSwap>
      <SettingsLeavePrompt unsaved={unsaved} />
    </div>
  );
}
