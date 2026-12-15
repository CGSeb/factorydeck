import { type ReactElement, type RefObject, useState } from 'react';
import { AutomationSection } from './AutomationSection.tsx';
import { GitHostSection } from './GitHostSection.tsx';
import { IssueTrackerSlot } from './IssueTrackerSection.tsx';
import { renderRouterLink } from './Layout.tsx';
import { NotificationsSlot } from './NotificationsSection.tsx';
import type { SettingsContext } from './project-settings-context.ts';
import type { ProjectSettingsSections } from './project-settings-sources.ts';
import type { ListedProject, SaveProject } from './projects-api.ts';
import { ProjectGeneralSection } from './ProjectGeneralSection.tsx';
import { ProjectRuleSections } from './ProjectRuleSections.tsx';
import {
  SettingsTabPanel,
  type SettingsTabPanels,
} from './ProjectSettingsTabs.tsx';
import type { useUnsaved } from './SettingsLeavePrompt.tsx';
import './projects.css';

export type SectionChanges = Omit<ReturnType<typeof useUnsaved>, 'unsaved'> & {
  onGeneralChanged: (changed: boolean) => void;
};

export interface ProjectSettingsPanelsProps {
  project: ListedProject;
  context: SettingsContext & { onReload: () => void };
  sources: ProjectSettingsSections;
  saveProject: SaveProject;
  onSaved: (project: ListedProject) => void;
  changes: SectionChanges;
  titleRef: RefObject<HTMLHeadingElement | null>;
  panels: SettingsTabPanels;
}

function RulesAndIntegrations({
  project,
  context,
  sources,
  onSaved,
  changes,
  panels,
}: Omit<ProjectSettingsPanelsProps, 'saveProject' | 'titleRef'>): ReactElement {
  const { saveToken, removeToken } = sources;
  const [trackerSaves, setTrackerSaves] = useState(0);
  return (
    <>
      <SettingsTabPanel tab="rules" panels={panels} pair>
        <ProjectRuleSections
          project={project}
          sources={sources}
          reload={trackerSaves}
          onRulesChanged={changes.onRulesChanged}
          onWorkItemRulesChanged={changes.onWorkItemRulesChanged}
        />
      </SettingsTabPanel>
      <SettingsTabPanel tab="integrations" panels={panels} pair>
        {saveToken !== undefined && removeToken !== undefined && (
          <GitHostSection
            key={`git-host-${String(project.id)}`}
            project={project}
            {...context}
            saveToken={saveToken}
            removeToken={removeToken}
            onSaved={onSaved}
            onChanged={changes.onGitHostChanged}
            renderLink={renderRouterLink}
          />
        )}
        <IssueTrackerSlot
          project={project}
          refreshSeconds={context.refreshSeconds}
          onTrackerSaved={() => {
            setTrackerSaves((count) => count + 1);
          }}
          sources={sources}
          onChanged={changes.onTrackerChanged}
          renderLink={renderRouterLink}
        />
      </SettingsTabPanel>
    </>
  );
}

export function ProjectSettingsPanels(
  props: ProjectSettingsPanelsProps,
): ReactElement {
  const { project, sources, onSaved, changes, panels } = props;
  const { saveAutomation } = sources;
  return (
    <>
      <SettingsTabPanel tab="general" panels={panels}>
        <ProjectGeneralSection
          key={project.id}
          project={project}
          saveProject={props.saveProject}
          onSaved={onSaved}
          onChanged={changes.onGeneralChanged}
        />
      </SettingsTabPanel>
      <RulesAndIntegrations key={`later-${String(project.id)}`} {...props} />
      <SettingsTabPanel tab="automation" panels={panels}>
        {saveAutomation !== undefined && (
          <AutomationSection
            key={`automation-${String(project.id)}`}
            project={project}
            saveAutomation={saveAutomation}
            onSaved={onSaved}
            onChanged={changes.onAutomationChanged}
          />
        )}
      </SettingsTabPanel>
      <SettingsTabPanel tab="notifications" panels={panels}>
        <NotificationsSlot
          key={`notifications-${String(project.id)}`}
          project={project}
          refreshSeconds={props.context.refreshSeconds}
          titleRef={props.titleRef}
          onChanged={changes.onWebhookChanged}
          sources={sources}
        />
      </SettingsTabPanel>
    </>
  );
}
