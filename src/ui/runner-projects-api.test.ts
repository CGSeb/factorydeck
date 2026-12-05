import { describe, expect, it } from 'vitest';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import {
  isProjectList,
  runnerProjectsSaver,
  runnerTokenProjectsSaver,
  teamProjectsLoader,
} from './runner-projects-api.ts';
import {
  EDIT_PROJECTS,
  editProjectsLabel,
  projectsText,
  projectsTitle,
} from './runner-projects-view.ts';

function answering(status: number, body?: unknown) {
  const calls: { path: string; method: string; body: unknown }[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    calls.push({
      path: typeof input === 'string' ? input : '',
      method: init?.method ?? 'GET',
      body: init?.body,
    });
    return Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
      }),
    );
  };
  return { fetchImpl, calls };
}

function failing(): typeof fetch {
  return () => Promise.reject(new TypeError('offline'));
}

const listed = (id: number, name: string) => ({
  id,
  name,
  slug: name,
  remote: `git.example.test/${name}`,
  createdAt: '2026-03-10T09:00:00Z',
});

describe('teamProjectsLoader', () => {
  it('reads id, name and remote, sorted by name without letter case', async () => {
    const { fetchImpl, calls } = answering(200, {
      status: 'ok',
      projects: [listed(2, 'Beta'), listed(1, 'alpha'), listed(3, 'beta')],
    });
    expect(await teamProjectsLoader(fetchImpl)()).toEqual({
      status: 'ok',
      projects: [
        { id: 1, name: 'alpha', remote: 'git.example.test/alpha' },
        { id: 2, name: 'Beta', remote: 'git.example.test/Beta' },
        { id: 3, name: 'beta', remote: 'git.example.test/beta' },
      ],
    });
    expect(calls).toEqual([
      { path: '/api/admin/projects', method: 'GET', body: undefined },
    ]);
  });

  it('fails on a refusal, an unreachable database, a bad body and no answer', async () => {
    const failed = { status: 'failed' };
    for (const [status, body] of [
      [403, { error: 'Managers only' }],
      [503, { status: 'unreachable', refreshSeconds: 10 }],
      [200, { status: 'ok', projects: [{ id: 'x' }] }],
      [200, { status: 'ok' }],
      [200, [1]],
    ] as const) {
      const { fetchImpl } = answering(status, body);
      expect(await teamProjectsLoader(fetchImpl)()).toEqual(failed);
    }
    expect(await teamProjectsLoader(failing())()).toEqual(failed);
  });

  it('fails on a body that is not JSON', async () => {
    const fetchImpl: typeof fetch = () =>
      Promise.resolve(new Response('<html>', { status: 200 }));
    expect(await teamProjectsLoader(fetchImpl)()).toEqual({ status: 'failed' });
  });

  it('reads an empty team', async () => {
    const { fetchImpl } = answering(200, { status: 'ok', projects: [] });
    expect(await teamProjectsLoader(fetchImpl)()).toEqual({
      status: 'ok',
      projects: [],
    });
  });
});

describe('the savers', () => {
  it('put the choice of a token and of a runner', async () => {
    const token = answering(204);
    expect(await runnerTokenProjectsSaver(token.fetchImpl)(3, [1, 2])).toEqual({
      status: 'saved',
    });
    expect(token.calls).toEqual([
      {
        path: '/api/runner-tokens/3/projects',
        method: 'PUT',
        body: JSON.stringify({ projects: [1, 2] }),
      },
    ]);
    const runner = answering(204);
    await runnerProjectsSaver(runner.fetchImpl)(4, null);
    expect(runner.calls).toEqual([
      {
        path: '/api/runners/4/projects',
        method: 'PUT',
        body: JSON.stringify({ projects: null }),
      },
    ]);
  });

  it('puts a 400 under the choice', async () => {
    const { fetchImpl } = answering(400, {
      error: 'Select at least one project',
      field: 'projects',
    });
    expect(await runnerTokenProjectsSaver(fetchImpl)(3, [])).toEqual({
      status: 'invalid',
      message: 'Select at least one project',
    });
  });

  it('marks a 404 as gone, with its message', async () => {
    const { fetchImpl } = answering(404, { error: 'Runner not found' });
    expect(await runnerProjectsSaver(fetchImpl)(4, 'all')).toEqual({
      status: 'failed',
      message: 'Runner not found',
      gone: true,
    });
  });

  it('puts the other refusals under the buttons', async () => {
    const forbidden = answering(403, { error: 'Managers only' });
    expect(await runnerProjectsSaver(forbidden.fetchImpl)(4, 'all')).toEqual({
      status: 'failed',
      message: 'Managers only',
    });
    const unreachable = answering(503, { status: 'unreachable' });
    expect(await runnerProjectsSaver(unreachable.fetchImpl)(4, 'all')).toEqual({
      status: 'failed',
      message: DATABASE_UNREACHABLE,
    });
    const unreadable = answering(500);
    expect(await runnerProjectsSaver(unreadable.fetchImpl)(4, 'all')).toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
    expect(await runnerProjectsSaver(failing())(4, 'all')).toEqual({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    });
  });
});

describe('isProjectList', () => {
  it('accepts all and lists of named projects', () => {
    expect(isProjectList('all')).toBe(true);
    expect(isProjectList([])).toBe(true);
    expect(isProjectList([{ id: 1, name: 'alpha' }])).toBe(true);
    expect(isProjectList(null)).toBe(false);
    expect(isProjectList('none')).toBe(false);
    expect(isProjectList([{ id: 1 }])).toBe(false);
  });
});

describe('projects text', () => {
  it('names all projects, the selection or none', () => {
    expect(projectsText('all')).toBe('All projects');
    expect(projectsText([])).toBe('None');
    expect(
      projectsText([
        { id: 1, name: 'alpha' },
        { id: 2, name: 'Beta' },
      ]),
    ).toBe('alpha, Beta');
  });

  it('labels the button and the dialog', () => {
    expect(EDIT_PROJECTS).toBe('Edit projects');
    expect(editProjectsLabel('fleet')).toBe('Edit projects of fleet');
    expect(projectsTitle('fleet')).toBe('Projects of fleet');
  });
});
