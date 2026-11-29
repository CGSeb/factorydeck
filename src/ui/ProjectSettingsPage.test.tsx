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
import { SAVE, SAVED } from './project-settings-form.ts';
import type {
  ListedProject,
  LoadProjects,
  SaveProject,
  SaveProjectOutcome,
} from './projects-api.ts';
import { someProjects } from './projects-list-fixtures.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import { memoryDataRouter } from './story-router.ts';

const first = someProjects[0];
if (first === undefined) throw new Error('No project fixture');
const atlas: ListedProject = { ...first, name: 'Atlas' };

function heldServer() {
  let stored = atlas;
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
          path: '/projects/:slug',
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
