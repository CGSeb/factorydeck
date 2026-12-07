import { describe, expect, it } from 'vitest';
import { linearProjectOf } from './linear-project.ts';

const REQUEST = {
  team: 'ENG',
  project: 'p1',
  label: 'web',
  states: ['Todo', 'Done'],
};

const UNREACHABLE = {
  status: 'unreachable',
  error: 'TRACKER_UNREACHABLE',
  message: 'Linear did not answer.',
};

function answer(data: unknown) {
  return { status: 200, headers: {}, body: { data } };
}

function team(extra: Record<string, unknown> = {}) {
  return {
    key: 'ENG',
    projects: { nodes: [{ id: 'p1', name: 'Web app' }] },
    states: { nodes: [{ name: 'Todo' }, { name: 'Done' }, { id: 'x' }] },
    ...extra,
  };
}

function data(teamNode: unknown, labels: unknown[] = []) {
  return {
    viewer: { id: 'u' },
    teams: { nodes: [teamNode] },
    issueLabels: { nodes: labels },
  };
}

describe('linearProjectOf', () => {
  it('reads the team, its project, the label and the states found', () => {
    expect(
      linearProjectOf(
        answer(data(team(), [{ name: 'web', team: { key: 'ENG' } }])),
        REQUEST,
      ),
    ).toEqual({
      status: 'ok',
      team: {
        project: { id: 'p1', name: 'Web app' },
        label: true,
        states: ['Todo', 'Done'],
      },
    });
  });

  it('finds a workspace label, and no label of another team', () => {
    const workspace = linearProjectOf(
      answer(data(team(), [{ name: 'web', team: null }])),
      REQUEST,
    );
    expect(workspace).toMatchObject({ team: { label: true } });
    const other = linearProjectOf(
      answer(data(team(), [{ name: 'web', team: { key: 'OPS' } }])),
      REQUEST,
    );
    expect(other).toMatchObject({ team: { label: false } });
  });

  it('answers no team, and no project when the team has none of that id', () => {
    expect(
      linearProjectOf(answer({ viewer: {}, teams: { nodes: [] } }), REQUEST),
    ).toEqual({ status: 'ok', team: null });
    expect(
      linearProjectOf(
        answer(data(team({ projects: { nodes: [{ id: 'p2', name: 'B' }] } }))),
        { ...REQUEST, label: null },
      ),
    ).toMatchObject({ team: { project: null, label: true } });
  });

  it.each([
    ['no data', null],
    ['no viewer', { teams: { nodes: [] } }],
    ['no teams', { viewer: {} }],
    ['no projects', data(team({ projects: null }))],
    ['no states', data(team({ states: [] }))],
    ['no labels', { viewer: {}, teams: { nodes: [team()] } }],
  ])('is unreachable for an answer with %s', (_name, body) => {
    expect(linearProjectOf(answer(body), REQUEST)).toEqual(UNREACHABLE);
  });

  it('answers the refusals of Linear', () => {
    expect(
      linearProjectOf({ status: 401, headers: {}, body: {} }, REQUEST),
    ).toMatchObject({ status: 'refused', error: 'BAD_TOKEN' });
    expect(
      linearProjectOf({ status: 200, headers: {}, body: 'text' }, REQUEST),
    ).toEqual(UNREACHABLE);
  });
});
