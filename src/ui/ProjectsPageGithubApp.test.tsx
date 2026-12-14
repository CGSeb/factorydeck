// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  READY_MANIFEST,
  appLoaderOf,
  appRead,
  someApp,
  starterOf,
} from './github-app-fixtures.ts';
import type { ForgetGithubApp } from './github-app-api.ts';
import type { LoadProjects } from './projects-api.ts';
import { projectsResponse, someProjects } from './projects-list-fixtures.ts';
import { ProjectsPage } from './ProjectsPage.tsx';
import { storyGate } from './story-gate.ts';
import { memoryDataRouter } from './story-router.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function page(loadProjects: LoadProjects): void {
  render(
    memoryDataRouter('/projects#github-app', [
      {
        path: '/projects',
        element: (
          <ProjectsPage
            loadProjects={loadProjects}
            loadGithubApp={appLoaderOf(appRead(someApp))}
            startGithubApp={starterOf(READY_MANIFEST)}
            forgetGithubApp={vi.fn<ForgetGithubApp>()}
          />
        ),
      },
    ]),
  );
}

describe('GitHub App section scroll', () => {
  it('scrolls to the section once, also when it shows again after the list was unreachable', async () => {
    const scroll = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>();
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(
      scroll,
    );
    const down = storyGate();
    const back = storyGate();
    let calls = 0;
    const loadProjects = vi.fn<LoadProjects>(async () => {
      calls += 1;
      if (calls === 1) {
        return { ...projectsResponse(someProjects), refreshSeconds: 0.05 };
      }
      if (calls === 2) {
        await down.passed();
        return { status: 'unreachable', refreshSeconds: 0.05 };
      }
      if (calls === 3) {
        await back.passed();
        return { ...projectsResponse(someProjects), refreshSeconds: 0.05 };
      }
      return projectsResponse(someProjects);
    });
    page(loadProjects);
    await screen.findByRole('heading', { level: 2, name: 'GitHub App' });
    await waitFor(() => {
      expect(scroll).toHaveBeenCalledTimes(1);
    });
    down.open();
    await waitFor(() => {
      expect(loadProjects).toHaveBeenCalledTimes(3);
    });
    expect(scroll).toHaveBeenCalledTimes(1);
    back.open();
    await waitFor(() => {
      expect(loadProjects).toHaveBeenCalledTimes(4);
    });
    expect(
      screen.getByRole('heading', { level: 2, name: 'GitHub App' }),
    ).toBeDefined();
    expect(scroll).toHaveBeenCalledTimes(1);
  });
});
