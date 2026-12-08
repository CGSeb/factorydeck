// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_WORK_ITEM_RULES,
  GIT_HOST_PATTERN,
  defaultWorkItemRules as defaultsOfTeam,
} from '../roles/default-work-items.ts';
import type { LoadProjects } from './projects-api.ts';
import { gitHostTracker, linearTracker } from './project-tracker-fixtures.ts';
import { USE_GIT_HOST } from './project-tracker-view.ts';
import { someProjects } from './projects-list-fixtures.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import { memoryDataRouter } from './story-router.ts';
import type { StoredWorkItemRule } from './work-item-rules-api.ts';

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

const MARKER_PATTERN = DEFAULT_WORK_ITEM_RULES[0]?.pattern;

function workItemPanel(): HTMLElement {
  const heading = screen.getByRole('heading', { name: 'Work item rules' });
  const panel = heading.closest('section');
  if (panel === null) throw new Error('No work item rules panel');
  return panel;
}

function workItemPatterns(): string[] {
  return within(workItemPanel())
    .getAllByLabelText<HTMLInputElement>(/^Pattern of rule \d+$/)
    .map((field) => field.value);
}

describe('ProjectSettingsPage work item rules after a tracker switch', () => {
  afterEach(cleanup);

  it('reloads the defaults and moves unsaved default patterns to the new tracker', async () => {
    let team: string | null = 'ENG';
    let stored = defaultsOfTeam(team);
    const sent: StoredWorkItemRule[][] = [];
    render(
      memoryDataRouter('/projects/atlas', [
        {
          path: '/projects/:slug',
          element: (
            <ProjectSettingsPage
              loadProjects={loadProjects}
              saveProject={() => new Promise(() => undefined)}
              saveAutomation={() => new Promise(() => undefined)}
              loadWorkItemRules={() =>
                Promise.resolve({
                  status: 'ok',
                  refreshSeconds: 3600,
                  rules: stored,
                  defaults: defaultsOfTeam(team),
                })
              }
              saveWorkItemRules={(_id, rules) => {
                sent.push(rules);
                return new Promise(() => undefined);
              }}
              loadProjectTracker={() =>
                Promise.resolve(
                  team === null
                    ? { status: 'ok', tracker: gitHostTracker() }
                    : { status: 'ok', tracker: linearTracker() },
                )
              }
              loadTrackerOptions={() => new Promise(() => undefined)}
              switchToGitHost={() => {
                team = null;
                stored = stored.map((rule) =>
                  rule.from === 'marker'
                    ? rule
                    : { ...rule, pattern: GIT_HOST_PATTERN },
                );
                return Promise.resolve({
                  status: 'saved',
                  tracker: gitHostTracker(),
                });
              }}
            />
          ),
        },
      ]),
    );
    const [eng] = defaultsOfTeam('ENG').filter((rule) => rule.from === 'title');
    await waitFor(() => {
      expect(workItemPatterns()).toEqual([
        MARKER_PATTERN,
        eng?.pattern,
        eng?.pattern,
      ]);
    });
    const [marker] = within(workItemPanel()).getAllByLabelText(
      /^Pattern of rule \d+$/,
    );
    fireEvent.change(marker!, { target: { value: 'Ticket (\\d+)' } });
    fireEvent.click(screen.getByRole('button', { name: USE_GIT_HOST }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: USE_GIT_HOST }));
    await waitFor(() => {
      expect(workItemPatterns()).toEqual([
        'Ticket (\\d+)',
        GIT_HOST_PATTERN,
        GIT_HOST_PATTERN,
      ]);
    });
    fireEvent.click(
      within(workItemPanel()).getByRole('button', {
        name: 'Reset to defaults',
      }),
    );
    expect(workItemPatterns()).toEqual(
      DEFAULT_WORK_ITEM_RULES.map((rule) => rule.pattern),
    );
    expect(sent).toEqual([]);
  });
});
