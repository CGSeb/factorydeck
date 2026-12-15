// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GIT_HOST_PATTERN,
  defaultWorkItemRules,
  threadPattern,
} from '../roles/default-work-items.ts';
import { BUILT_IN_RULES } from './BuiltInRules.tsx';
import type { ProjectTracker } from './project-tracker-api.ts';
import {
  gitHostTracker,
  linearTracker,
  optionsLoaderOf,
} from './project-tracker-fixtures.ts';
import { ISSUE_TRACKER, USE_GIT_HOST } from './project-tracker-view.ts';
import type { LoadProjects } from './projects-api.ts';
import { someProjects } from './projects-list-fixtures.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import { memoryDataRouter } from './story-router.ts';
import { savedAs, trackerFromBody } from './tracker-form-fixtures.ts';
import {
  someConnections,
  trackersLoaderOf,
  trackersResponse,
} from './trackers-fixtures.ts';
import type {
  LoadWorkItemRules,
  SaveWorkItemRules,
  StoredWorkItemRule,
} from './work-item-rules-api.ts';

const first = someProjects[0];
if (first === undefined) throw new Error('No project fixture');

const loadProjects: LoadProjects = () =>
  Promise.resolve({
    status: 'ok',
    refreshSeconds: 3600,
    secretKey: true,
    projects: [{ ...first, name: 'Atlas' }],
    pendingRemotes: [],
    noRemote: null,
  });

const ENG_PATTERN = threadPattern('ENG');

const added: StoredWorkItemRule[] = [{ from: 'branch', pattern: '^f/(\\d+)' }];

function openTab(label: string): void {
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${label}`) }));
}

function workItemPanel(): HTMLElement {
  const heading = screen.getByRole('heading', { name: 'Work item rules' });
  const panel = heading.closest('section');
  if (panel === null) throw new Error('No work item rules panel');
  return panel;
}

function addedPatterns(): string[] {
  return within(workItemPanel())
    .getAllByLabelText<HTMLInputElement>(/^Pattern of rule \d+$/)
    .map((field) => field.value);
}

function builtInPatterns(): string[] {
  const table = within(workItemPanel()).getByRole('table', {
    name: BUILT_IN_RULES,
  });
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[1]?.textContent ?? '');
}

function renderPage(
  loadWorkItemRules: LoadWorkItemRules,
  tracker: { current: ProjectTracker },
  saveWorkItemRules = vi.fn<SaveWorkItemRules>(
    () => new Promise<never>(() => undefined),
  ),
): void {
  render(
    memoryDataRouter('/projects/atlas/rules', [
      {
        path: '/projects/:slug/*',
        element: (
          <ProjectSettingsPage
            loadProjects={loadProjects}
            saveProject={() => new Promise(() => undefined)}
            saveAutomation={() => new Promise(() => undefined)}
            loadWorkItemRules={loadWorkItemRules}
            saveWorkItemRules={saveWorkItemRules}
            loadProjectTracker={() =>
              Promise.resolve({ status: 'ok', tracker: tracker.current })
            }
            loadTrackerOptions={optionsLoaderOf()}
            loadTrackers={trackersLoaderOf(trackersResponse(someConnections))}
            saveProjectTracker={savedAs((body) => {
              tracker.current = trackerFromBody(body);
              return tracker.current;
            })}
            switchToGitHost={() => {
              tracker.current = gitHostTracker();
              return Promise.resolve({
                status: 'saved',
                tracker: tracker.current,
              });
            }}
          />
        ),
      },
    ]),
  );
}

function rulesOfTeam(tracker: { current: ProjectTracker }): LoadWorkItemRules {
  return vi.fn<LoadWorkItemRules>(() =>
    Promise.resolve({
      status: 'ok' as const,
      refreshSeconds: 3600,
      rules: added,
      builtIn: defaultWorkItemRules(tracker.current.effectiveTeam),
    }),
  );
}

async function typeUnsavedEngRow(): Promise<void> {
  fireEvent.click(
    within(workItemPanel()).getByRole('button', { name: 'Add rule' }),
  );
  const fields = within(workItemPanel()).getAllByLabelText(
    /^Pattern of rule \d+$/,
  );
  fireEvent.change(fields.at(-1)!, { target: { value: ENG_PATTERN } });
  await waitFor(() => {
    expect(addedPatterns()).toEqual(['^f/(\\d+)', ENG_PATTERN]);
  });
}

describe('ProjectSettingsPage work item rules after a tracker save', () => {
  afterEach(cleanup);

  it('shows the new team pattern at once and never rewrites unsaved rows', async () => {
    const tracker = { current: linearTracker() };
    const save = vi.fn<SaveWorkItemRules>(
      () => new Promise<never>(() => undefined),
    );
    renderPage(rulesOfTeam(tracker), tracker, save);
    await waitFor(() => {
      expect(addedPatterns()).toEqual(['^f/(\\d+)']);
    });
    await typeUnsavedEngRow();
    const disclosure = within(workItemPanel()).getByRole('button', {
      name: BUILT_IN_RULES,
    });
    fireEvent.click(disclosure);
    expect(builtInPatterns()).toEqual([
      defaultWorkItemRules('ENG')[0]?.pattern,
      ENG_PATTERN,
      ENG_PATTERN,
    ]);
    openTab('Integrations');
    fireEvent.click(screen.getByRole('button', { name: USE_GIT_HOST }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: USE_GIT_HOST }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    openTab('Rules');
    await waitFor(() => {
      expect(builtInPatterns().slice(1)).toEqual([
        GIT_HOST_PATTERN,
        GIT_HOST_PATTERN,
      ]);
    });
    expect(addedPatterns()).toEqual(['^f/(\\d+)', ENG_PATTERN]);
    expect(disclosure.getAttribute('aria-expanded')).toBe('true');
    expect(save).not.toHaveBeenCalled();
  });

  it('reloads the section at once after a Linear save of the same team', async () => {
    const tracker = { current: linearTracker() };
    const load = rulesOfTeam(tracker);
    renderPage(load, tracker);
    await waitFor(() => {
      expect(addedPatterns()).toEqual(['^f/(\\d+)']);
    });
    await typeUnsavedEngRow();
    const loadsBefore = vi.mocked(load).mock.calls.length;
    openTab('Integrations');
    const trackerPanel = within(
      screen.getByRole('heading', { name: ISSUE_TRACKER }).closest('section')!,
    );
    fireEvent.click(await trackerPanel.findByRole('button', { name: 'Edit' }));
    const key = await trackerPanel.findByLabelText('Own API key');
    await waitFor(() => {
      expect(key.hasAttribute('disabled')).toBe(false);
    });
    fireEvent.change(key, { target: { value: 'lin_api_x' } });
    fireEvent.click(trackerPanel.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(vi.mocked(load).mock.calls.length).toBeGreaterThan(loadsBefore);
    });
    expect(tracker.current.effectiveTeam).toBe('ENG');
    openTab('Rules');
    expect(addedPatterns()).toEqual(['^f/(\\d+)', ENG_PATTERN]);
  });
});
