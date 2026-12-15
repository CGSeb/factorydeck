// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { CollectionResponse } from '../git-host/types.ts';
import type { RemoveTokenOutcome } from './git-host-token-api.ts';
import { REMOVE_TOKEN } from './git-host-view.ts';
import { Layout } from './Layout.tsx';
import { SAVE, SAVED } from './project-settings-form.ts';
import type {
  ListedProject,
  LoadProjects,
  SaveProject,
  SaveProjectOutcome,
} from './projects-api.ts';
import { gitHostTracker } from './project-tracker-fixtures.ts';
import { someProjects } from './projects-list-fixtures.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import { pendingRules, pendingRulesSave } from './role-rules-fixtures.ts';
import { memoryDataRouter } from './story-router.ts';
import { pendingWorkItemRules } from './work-item-rules-fixtures.ts';

const first = someProjects[0];
if (first === undefined) throw new Error('No project fixture');
const atlas: ListedProject = { ...first, name: 'Atlas' };

function heldServer(initial: ListedProject = atlas) {
  let stored = initial;
  let lists = 0;
  let holding = false;
  let release: () => void = () => undefined;
  const loadProjects: LoadProjects = () => {
    lists += 1;
    if (holding) return new Promise(() => undefined);
    return Promise.resolve({
      status: 'ok',
      refreshSeconds: 0.02,
      secretKey: true,
      projects: [stored],
      pendingRemotes: [],
      noRemote: null,
    });
  };
  const saveProject: SaveProject = (_id, changes) =>
    new Promise<SaveProjectOutcome>((done) => {
      release = () => {
        stored = { ...stored, ...changes };
        done({ status: 'saved', project: stored });
      };
    });
  return {
    loadProjects,
    saveProject,
    lists: () => lists,
    release: () => {
      holding = true;
      release();
    },
  };
}

const REMOTE = 'github.com/example/atlas-tools';

function shown(): { title: string; name: string; remote: string } {
  return {
    title: screen.getByRole('heading', { level: 1 }).textContent,
    name: screen.getByLabelText<HTMLInputElement>('Name').value,
    remote: screen.getByLabelText<HTMLInputElement>('Git remote').value,
  };
}

describe('ProjectSettingsPage', () => {
  afterEach(cleanup);

  it('shows the saved name and remote next to Saved when a refresh answered during the save', async () => {
    const server = heldServer();
    render(
      memoryDataRouter('/projects/atlas', [
        {
          path: '/projects/:slug/*',
          element: (
            <ProjectSettingsPage
              loadProjects={server.loadProjects}
              saveProject={server.saveProject}
            />
          ),
        },
      ]),
    );
    const field = await screen.findByLabelText<HTMLInputElement>('Name');
    fireEvent.change(field, { target: { value: 'Atlas tools' } });
    fireEvent.change(screen.getByLabelText('Git remote'), {
      target: { value: REMOTE },
    });
    fireEvent.click(screen.getByRole('button', { name: SAVE }));
    const sent = server.lists();
    await waitFor(() => {
      expect(server.lists()).toBeGreaterThan(sent + 1);
    });
    await act(async () => {
      server.release();
      await Promise.resolve();
    });
    await screen.findByText(SAVED);
    const reads = [shown()];
    for (let frame = 0; frame < 10; frame += 1) {
      // real-time-ok: samples the page over real frames to prove it never flickers; no event marks a frame without a change
      await act(() => new Promise((done) => setTimeout(done, 5)));
      reads.push(shown());
    }
    expect(new Set(reads.map((read) => read.title))).toEqual(
      new Set(['Atlas tools']),
    );
    expect(new Set(reads.map((read) => read.name))).toEqual(
      new Set(['Atlas tools']),
    );
    expect(new Set(reads.map((read) => read.remote))).toEqual(
      new Set([REMOTE]),
    );
  });
});

const NO_TOKEN_LINE = /No git host token for/;

function collection(removed: boolean): CollectionResponse {
  return {
    status: 'ok',
    refreshSeconds: 3600,
    collectedAt: null,
    failures: removed
      ? []
      : [
          {
            project: 'atlas',
            name: 'Atlas',
            gitHost: 'github',
            tracker: null,
            reason: 'Bad token',
          },
        ],
    missingTokens: removed ? [{ project: 'atlas', name: 'Atlas' }] : [],
  };
}

async function removeFromSettings(outcome: RemoveTokenOutcome) {
  let reads = 0;
  let removed = false;
  const loadCollection = (): Promise<CollectionResponse> => {
    reads += 1;
    return Promise.resolve(collection(removed));
  };
  const server = heldServer({ ...atlas, tokenSet: true });
  render(
    memoryDataRouter('/projects/atlas/integrations', [
      {
        element: (
          <Layout
            loadFactory={() => Promise.resolve(undefined)}
            loadCollection={loadCollection}
            refreshCollection={loadCollection}
          />
        ),
        children: [
          {
            path: '/projects/:slug/*',
            element: (
              <ProjectSettingsPage
                loadProjects={server.loadProjects}
                saveProject={server.saveProject}
                saveToken={() => new Promise(() => undefined)}
                removeToken={() => {
                  removed = outcome.status === 'removed';
                  return Promise.resolve(outcome);
                }}
              />
            ),
          },
        ],
      },
    ]),
  );
  await screen.findByText(/Could not read GitHub for Atlas/);
  fireEvent.click(await screen.findByRole('button', { name: REMOVE_TOKEN }));
  const before = reads;
  const confirm = screen.getAllByRole('button', {
    name: REMOVE_TOKEN,
    hidden: true,
  });
  await act(async () => {
    fireEvent.click(confirm[confirm.length - 1] as HTMLElement);
    await Promise.resolve();
  });
  return { reads: () => reads - before };
}

describe('ProjectSettingsPage under the layout', () => {
  afterEach(cleanup);

  it('reads the banner again at once after the token is removed', async () => {
    const { reads } = await removeFromSettings({ status: 'removed' });

    await screen.findByText(NO_TOKEN_LINE);
    expect(screen.queryByText(/Could not read GitHub/)).toBeNull();
    expect(reads()).toBe(1);
  });

  it('does not read the banner again when the removal fails', async () => {
    const { reads } = await removeFromSettings({
      status: 'failed',
      message: 'The server did not answer',
    });

    await screen.findByText('The server did not answer');
    expect(reads()).toBe(0);
    expect(screen.getByText(/Could not read GitHub for Atlas/)).toBeTruthy();
  });
});

describe('ProjectSettingsPage sections', () => {
  afterEach(cleanup);

  it('shows each tab with its own cards, in order, and an empty tab for a section it does not get', async () => {
    const server = heldServer();
    const trackerIds: number[] = [];
    render(
      memoryDataRouter('/projects/atlas', [
        {
          path: '/projects/:slug/*',
          element: (
            <ProjectSettingsPage
              loadProjects={server.loadProjects}
              saveProject={server.saveProject}
              loadRoleRules={pendingRules()}
              saveRoleRules={pendingRulesSave()}
              loadWorkItemRules={pendingWorkItemRules()}
              saveWorkItemRules={() => new Promise(() => undefined)}
              saveToken={() => new Promise(() => undefined)}
              removeToken={() => new Promise(() => undefined)}
              saveAutomation={() => new Promise(() => undefined)}
              loadProjectTracker={(id) => {
                trackerIds.push(id);
                return Promise.resolve({
                  status: 'ok',
                  tracker: gitHostTracker(),
                });
              }}
              loadTrackerOptions={() => new Promise(() => undefined)}
              switchToGitHost={() => new Promise(() => undefined)}
            />
          ),
        },
      ]),
    );
    await screen.findByText(/^Tickets are the issues of /);
    const cards: Record<string, string[]> = {};
    for (const tab of [
      'General',
      'Rules',
      'Integrations',
      'Automation',
      'Notifications',
    ]) {
      fireEvent.click(screen.getByRole('tab', { name: tab }));
      await waitFor(() => {
        expect(
          screen
            .getByRole('tab', { selected: true })
            .getAttribute('aria-label'),
        ).toBe(tab);
      });
      cards[tab] = screen
        .queryAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent);
    }
    expect(cards).toEqual({
      General: ['General'],
      Rules: ['Role rules', 'Work item rules'],
      Integrations: ['Git host', 'Issue tracker'],
      Automation: ['Automation'],
      Notifications: [],
    });
    expect(new Set(trackerIds)).toEqual(new Set([atlas.id]));
  });
});
