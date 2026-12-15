// @vitest-environment happy-dom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Job, LoadJob } from './job-api.ts';
import { eventsOf, jobLoaderOf, okView, runningJob } from './job-fixtures.ts';
import { JobPage } from './JobPage.tsx';
import { SAVE } from './project-settings-form.ts';
import type {
  ListedProject,
  LoadProjects,
  SaveProject,
} from './projects-api.ts';
import {
  pendingProjects,
  projectsLoaderOf,
  projectsResponse,
  someProjects,
} from './projects-list-fixtures.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import {
  detailLoader,
  detailResponse,
  notFoundResponse,
  sessionWithSubAgents,
} from './session-fixtures.ts';
import type { SessionResponse } from '../sessions/types.ts';
import type { LoadSession } from './sessions-api.ts';
import { SessionPage } from './SessionPage.tsx';
import { skillLoader, writeSpecDetail } from './skill-fixtures.ts';
import { SkillPage } from './SkillPage.tsx';
import {
  STALE_TITLE,
  type TestPage,
  answersAfterGate,
  held,
  renderInLayout,
} from './tab-title-fixtures.ts';

const never = (): Promise<never> => new Promise(() => undefined);

function jobPage(loadJob: LoadJob): TestPage {
  return {
    path: 'jobs/:id',
    element: (
      <JobPage
        loadJob={loadJob}
        loadRunEvents={eventsOf([])}
        cancelJob={never}
        rerunJob={never}
      />
    ),
  };
}

function sessionPage(loadSession: LoadSession): TestPage {
  return {
    path: 'sessions/:id',
    element: <SessionPage loadSession={loadSession} />,
  };
}

const first = someProjects[0];
if (first === undefined) throw new Error('No project fixture');
const atlas: ListedProject = { ...first, name: 'Atlas tools' };

function projectPage(
  loadProjects: LoadProjects,
  saveProject: SaveProject = never,
): TestPage {
  return {
    path: 'projects/:slug/*',
    element: (
      <ProjectSettingsPage
        loadProjects={loadProjects}
        saveProject={saveProject}
      />
    ),
  };
}

function projectServer(): {
  loadProjects: LoadProjects;
  saveProject: SaveProject;
} {
  let stored = atlas;
  return {
    loadProjects: () => Promise.resolve(projectsResponse([stored])),
    saveProject: (_id, changes) => {
      stored = { ...stored, ...changes };
      return Promise.resolve({ status: 'saved', project: stored });
    },
  };
}

describe('the tab title of a detail page', () => {
  beforeEach(() => {
    document.title = STALE_TITLE;
  });
  afterEach(() => {
    cleanup();
  });

  it('reads Job while the job loads', async () => {
    const answer = held<undefined>();
    renderInLayout('/jobs/3', [jobPage(() => answer.promise)]);
    await screen.findAllByRole('status', { name: 'Loading' });
    expect(document.title).toBe('Job · FactoryDeck');
  });

  it('names a job by its header title', async () => {
    renderInLayout('/jobs/3', [jobPage(jobLoaderOf(okView(runningJob)))]);
    const { number, title } = runningJob.issue;
    await expect
      .poll(() => document.title)
      .toBe(`Build ${title ?? ''} (#${String(number)}) · FactoryDeck`);
  });

  it('names a job without a collected title by its number', async () => {
    const untitled: Job = {
      ...runningJob,
      kind: 'fix',
      issue: { number: 43, reference: '43', title: null },
    };
    renderInLayout('/jobs/3', [jobPage(jobLoaderOf(okView(untitled)))]);
    await expect.poll(() => document.title).toBe('Fix #43 · FactoryDeck');
  });

  it('reads Job when the job is not found', async () => {
    renderInLayout('/jobs/3', [
      jobPage(jobLoaderOf({ status: 'not-found', refreshSeconds: 3600 })),
    ]);
    await screen.findByText(/not found/i);
    await expect.poll(() => document.title).toBe('Job · FactoryDeck');
  });

  it('names a session by its header title', async () => {
    renderInLayout('/sessions/abc', [
      sessionPage(detailLoader(detailResponse(sessionWithSubAgents))),
    ]);
    await expect
      .poll(() => document.title)
      .toBe(`${sessionWithSubAgents.title} · FactoryDeck`);
  });

  it('names an untitled session by its header fallback', async () => {
    const untitled = {
      ...sessionWithSubAgents,
      title: '',
      id: '0123456789abcdef',
      agent: 'claude-code',
    };
    renderInLayout('/sessions/0123456789abcdef', [
      sessionPage(detailLoader(detailResponse(untitled))),
    ]);
    await screen.findByRole('heading', { level: 1, name: '01234567' });
    await expect.poll(() => document.title).toBe('01234567 · FactoryDeck');
  });

  it('reads Session when the session is not found', async () => {
    renderInLayout('/sessions/abc', [
      sessionPage(detailLoader(notFoundResponse)),
    ]);
    await screen.findByText('Session not found.');
    await expect.poll(() => document.title).toBe('Session · FactoryDeck');
  });

  it('follows a session title that arrives with the refresh', async () => {
    const answer = (title: string): SessionResponse => ({
      status: 'ok',
      refreshSeconds: 0.01,
      session: { ...sessionWithSubAgents, title, id: 'abcdef0123' },
    });
    const server = answersAfterGate(answer(''), answer('Arrived title'));
    renderInLayout('/sessions/abcdef0123', [sessionPage(server.load)]);
    await expect.poll(() => document.title).toBe('abcdef01 · FactoryDeck');
    server.open();
    await expect.poll(() => document.title).toBe('Arrived title · FactoryDeck');
  });

  it('names a skill page by its decoded name', async () => {
    renderInLayout('/stats/skills/kit%3Areview', [
      {
        path: 'stats/skills/:name',
        element: <SkillPage loadSkill={skillLoader(writeSpecDetail)} />,
      },
    ]);
    await expect.poll(() => document.title).toBe('kit:review · FactoryDeck');
  });

  it('names a project by its slug while it loads, and when it is not found', async () => {
    renderInLayout('/projects/atlas', [projectPage(pendingProjects())]);
    await expect.poll(() => document.title).toBe('atlas · FactoryDeck');
    cleanup();
    document.title = STALE_TITLE;
    renderInLayout('/projects/gone', [
      projectPage(projectsLoaderOf(projectsResponse([atlas]))),
    ]);
    await expect.poll(() => document.title).toBe('gone · FactoryDeck');
  });

  it('names a project by its display name and follows a rename at once', async () => {
    const server = projectServer();
    renderInLayout('/projects/atlas', [
      projectPage(server.loadProjects, server.saveProject),
    ]);
    await expect.poll(() => document.title).toBe('Atlas tools · FactoryDeck');
    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: 'Renamed' },
    });
    fireEvent.click(screen.getByRole('button', { name: SAVE }));
    await expect.poll(() => document.title).toBe('Renamed · FactoryDeck');
  });
});
