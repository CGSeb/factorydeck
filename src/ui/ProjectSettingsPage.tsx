import { type ReactElement, useId, useRef } from 'react';
import { useParams } from 'react-router';
import { Field } from './AddProjectDialog.tsx';
import type { SaveAutomation } from './automation-api.ts';
import { AutomationSection } from './AutomationSection.tsx';
import { PageHeader } from './components/PageHeader.tsx';
import { Panel } from './components/Panel.tsx';
import { StatusLine } from './components/StatusLine.tsx';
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
import {
  SAVE,
  SAVED,
  SAVING,
  type SettingsForm,
  useSettingsForm,
} from './project-settings-form.ts';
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
import { RoleRulesSection } from './RoleRulesSection.tsx';
import { SettingsLeavePrompt, useUnsaved } from './SettingsLeavePrompt.tsx';
import { useSettings } from './project-settings-load.ts';
import type {
  LoadWorkItemRules,
  SaveWorkItemRules,
} from './work-item-rules-api.ts';
import { useTabItem } from './tab-title.ts';
import { WorkItemRulesSection } from './WorkItemRulesSection.tsx';
import './invitations.css';
import './projects.css';

export interface ProjectSettingsPageProps extends MaybeTrackerSources {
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

const LOADING = 'Loading…';

function SaveActions({ form }: { form: SettingsForm }): ReactElement {
  return (
    <>
      <p className="fd-setup-error" role="alert">
        {form.errors.form}
      </p>
      <div className="fd-project-settings-actions">
        <button
          type="submit"
          className="fd-control fd-dialog-button"
          data-primary="true"
          disabled={form.saving || !form.changed}
        >
          {form.saving ? SAVING : SAVE}
        </button>
        <span className="fd-project-settings-saved" role="status">
          {form.saved ? SAVED : ''}
        </span>
      </div>
      <p className="fd-setup-error fd-project-settings-missing" role="alert">
        {form.errors.missing}
      </p>
    </>
  );
}

function GeneralSection({
  project,
  saveProject,
  onSaved,
}: {
  project: ListedProject;
  saveProject: SaveProject;
  onSaved: (project: ListedProject) => void;
}): ReactElement {
  const id = useId();
  const name = useRef<HTMLInputElement | null>(null);
  const remote = useRef<HTMLInputElement | null>(null);
  const form = useSettingsForm(project, saveProject, onSaved, { name, remote });
  return (
    <Panel heading="General">
      <form
        className="fd-project-settings-form"
        noValidate
        aria-busy={form.saving}
        onSubmit={(event) => void form.submit(event)}
      >
        <Field
          id={id}
          field="name"
          label="Name"
          value={form.values.name}
          error={form.errors.name}
          input={(element) => {
            name.current = element;
          }}
          onChange={(value) => {
            form.change('name', value);
          }}
        />
        <Field
          id={id}
          field="remote"
          label="Git remote"
          value={form.values.remote}
          error={form.errors.remote}
          input={(element) => {
            remote.current = element;
          }}
          onChange={(value) => {
            form.change('remote', value);
          }}
        />
        <SaveActions form={form} />
      </form>
    </Panel>
  );
}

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
  if (view === undefined) return <StatusLine>{LOADING}</StatusLine>;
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
  gitHost: SettingsContext;
  sources: Omit<ProjectSettingsSections, 'saveAutomation'>;
  onSaved: (project: ListedProject) => void;
  changes: SectionChanges;
}): ReactElement {
  const { loadRoleRules, saveRoleRules, loadWorkItemRules, saveWorkItemRules } =
    sources;
  const { saveToken, removeToken } = sources;
  return (
    <>
      {loadRoleRules !== undefined && saveRoleRules !== undefined && (
        <RoleRulesSection
          key={`rules-${String(project.id)}`}
          project={project}
          loadRoleRules={loadRoleRules}
          saveRoleRules={saveRoleRules}
          onChanged={changes.onRulesChanged}
        />
      )}
      {loadWorkItemRules !== undefined && saveWorkItemRules !== undefined && (
        <WorkItemRulesSection
          key={`work-item-rules-${String(project.id)}`}
          project={project}
          loadWorkItemRules={loadWorkItemRules}
          saveWorkItemRules={saveWorkItemRules}
          onChanged={changes.onWorkItemRulesChanged}
        />
      )}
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
        sources={sources}
        onChanged={changes.onTrackerChanged}
        renderLink={renderRouterLink}
      />
    </>
  );
}

export function ProjectSettingsPage({
  loadProjects,
  saveProject,
  removeToken,
  saveAutomation,
  ...sources
}: ProjectSettingsPageProps): ReactElement {
  const announcedRemoval = useAnnouncedTokenRemoval(removeToken);
  const { slug = '' } = useParams();
  const selected = useProject();
  const { view, project, onSaved } = useSettings(loadProjects, slug);
  useTabItem(project?.name);
  const { unsaved, onAutomationChanged, ...changes } = useUnsaved();
  return (
    <div className="fd-projects-page">
      <PageHeader
        back={{ label: 'Projects', href: withProject(PROJECTS_PATH, selected) }}
        title={project?.name ?? slug}
        {...(project === undefined ? {} : { summary: projectSummary(project) })}
        pending={view === undefined}
        renderLink={renderRouterLink}
      />
      <SettingsContent
        view={view}
        selected={selected}
        slug={slug}
        project={project}
        section={(shown, context) => (
          <>
            <GeneralSection
              key={shown.id}
              project={shown}
              saveProject={saveProject}
              onSaved={onSaved}
            />
            <LaterSections
              key={`later-${String(shown.id)}`}
              project={shown}
              gitHost={context}
              sources={{ ...sources, removeToken: announcedRemoval }}
              onSaved={onSaved}
              changes={changes}
            />
            {saveAutomation !== undefined && (
              <AutomationSection
                key={`automation-${String(shown.id)}`}
                project={shown}
                saveAutomation={saveAutomation}
                onSaved={onSaved}
                onChanged={onAutomationChanged}
              />
            )}
          </>
        )}
      />
      <SettingsLeavePrompt unsaved={unsaved} />
    </div>
  );
}
