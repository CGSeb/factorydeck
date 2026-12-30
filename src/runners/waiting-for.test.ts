import { describe, expect, it } from 'vitest';
import { type OnlineRunner, waitingFor } from './waiting-for.ts';

const job = (
  runsOn: string[],
  agent = 'codex',
  projectId = 1,
  tracker: 'linear' | null = null,
) => ({ agent, roleAgents: [] as string[], runsOn, projectId, tracker });

describe('waitingFor', () => {
  it('names the agent when no online runner reports it', () => {
    expect(
      waitingFor(job(['gpu']), [
        {
          id: 1,
          agents: ['claude-code'],
          labels: ['gpu'],
          trackers: [],
          projects: 'all',
        },
      ]),
    ).toEqual({ agent: 'codex', labels: [], project: false, tracker: null });
    expect(waitingFor(job([]), [])).toEqual({
      agent: 'codex',
      labels: [],
      project: false,
      tracker: null,
    });
  });

  it('is null when one runner reports the agent and holds every label', () => {
    expect(
      waitingFor(job(['gpu', 'linux']), [
        {
          id: 1,
          agents: ['codex'],
          labels: ['gpu'],
          trackers: [],
          projects: 'all',
        },
        {
          id: 2,
          agents: ['codex'],
          labels: ['arm', 'gpu', 'linux'],
          trackers: [],
          projects: 'all',
        },
      ]),
    ).toBeNull();
    expect(
      waitingFor(job([]), [
        { id: 1, agents: ['codex'], labels: [], trackers: [], projects: 'all' },
      ]),
    ).toBeNull();
  });

  it('lists the labels missing on the closest runner reporting the agent, sorted', () => {
    expect(
      waitingFor(job(['linux', 'gpu', 'big']), [
        { id: 1, agents: ['codex'], labels: [], trackers: [], projects: 'all' },
        {
          id: 2,
          agents: ['codex'],
          labels: ['big'],
          trackers: [],
          projects: 'all',
        },
        {
          id: 3,
          agents: ['claude-code'],
          labels: ['big', 'gpu', 'linux'],
          trackers: [],
          projects: 'all',
        },
      ]),
    ).toEqual({
      agent: null,
      labels: ['gpu', 'linux'],
      project: false,
      tracker: null,
    });
  });

  it('names what the closest runner lacks when the labels are split across runners', () => {
    expect(
      waitingFor(job(['gpu', 'linux']), [
        {
          id: 4,
          agents: ['codex'],
          labels: ['linux'],
          trackers: [],
          projects: 'all',
        },
        {
          id: 2,
          agents: ['codex'],
          labels: ['gpu'],
          trackers: [],
          projects: 'all',
        },
      ]),
    ).toEqual({
      agent: null,
      labels: ['linux'],
      project: false,
      tracker: null,
    });
  });

  it('breaks a tie with the lowest runner id', () => {
    expect(
      waitingFor(job(['a', 'b']), [
        {
          id: 9,
          agents: ['codex'],
          labels: ['a'],
          trackers: [],
          projects: 'all',
        },
        {
          id: 5,
          agents: ['codex'],
          labels: ['b'],
          trackers: [],
          projects: 'all',
        },
      ]),
    ).toEqual({ agent: null, labels: ['a'], project: false, tracker: null });
  });

  it('sorts in plain code-unit order and compares labels exactly', () => {
    expect(
      waitingFor(job(['b', 'B', 'a-2', 'a.1']), [
        {
          id: 1,
          agents: ['codex'],
          labels: ['b'],
          trackers: [],
          projects: 'all',
        },
      ]),
    ).toEqual({
      agent: null,
      labels: ['B', 'a-2', 'a.1'],
      project: false,
      tracker: null,
    });
  });
});

describe('waitingFor with the allowed projects', () => {
  it('names the project when no runner reporting the agent is allowed it', () => {
    expect(
      waitingFor(job(['gpu'], 'codex', 7), [
        {
          id: 1,
          agents: ['codex'],
          labels: ['gpu'],
          trackers: [],
          projects: [8],
        },
        {
          id: 2,
          agents: ['claude-code'],
          labels: ['gpu'],
          trackers: [],
          projects: [7],
        },
        { id: 3, agents: ['codex'], labels: [], trackers: [], projects: [] },
      ]),
    ).toEqual({ agent: null, labels: [], project: true, tracker: null });
  });

  it('still names the agent first when no online runner reports it', () => {
    expect(
      waitingFor(job([], 'codex', 7), [
        {
          id: 1,
          agents: ['claude-code'],
          labels: [],
          trackers: [],
          projects: [7],
        },
      ]),
    ).toEqual({ agent: 'codex', labels: [], project: false, tracker: null });
  });

  it('computes the missing labels among the runners allowed the project', () => {
    expect(
      waitingFor(job(['gpu', 'linux'], 'codex', 7), [
        {
          id: 1,
          agents: ['codex'],
          labels: ['gpu', 'linux'],
          trackers: [],
          projects: [8],
        },
        {
          id: 2,
          agents: ['codex'],
          labels: ['gpu'],
          trackers: [],
          projects: [7],
        },
        { id: 3, agents: ['codex'], labels: [], trackers: [], projects: 'all' },
      ]),
    ).toEqual({
      agent: null,
      labels: ['linux'],
      project: false,
      tracker: null,
    });
  });

  it('is null when a runner allowed the project holds every label', () => {
    expect(
      waitingFor(job(['gpu'], 'codex', 7), [
        {
          id: 1,
          agents: ['codex'],
          labels: ['gpu'],
          trackers: [],
          projects: [7, 9],
        },
      ]),
    ).toBeNull();
  });
});

describe('waitingFor with the project tracker', () => {
  const runner = (
    id: number,
    trackers: string[],
    extra: Partial<OnlineRunner> = {},
  ): OnlineRunner => ({
    id,
    agents: ['codex'],
    labels: [],
    trackers,
    projects: 'all',
    ...extra,
  });

  it('names the tracker when no runner allowed the project holds its key', () => {
    expect(
      waitingFor(job(['gpu'], 'codex', 7, 'linear'), [
        runner(1, [], { labels: ['gpu'] }),
        runner(2, ['linear'], { projects: [8] }),
        runner(3, ['linear'], { agents: ['claude-code'] }),
      ]),
    ).toEqual({ agent: null, labels: [], project: false, tracker: 'linear' });
  });

  it('names the agent, then the project, before the tracker', () => {
    expect(
      waitingFor(job([], 'codex', 7, 'linear'), [
        runner(1, [], { agents: ['claude-code'] }),
      ]),
    ).toEqual({ agent: 'codex', labels: [], project: false, tracker: null });
    expect(
      waitingFor(job([], 'codex', 7, 'linear'), [
        runner(1, ['linear'], { projects: [8] }),
      ]),
    ).toEqual({ agent: null, labels: [], project: true, tracker: null });
  });

  it('names the labels the closest runner holding the key lacks', () => {
    expect(
      waitingFor(job(['gpu', 'linux'], 'codex', 7, 'linear'), [
        runner(1, [], { labels: ['gpu', 'linux'] }),
        runner(2, ['linear'], { labels: ['linux'] }),
      ]),
    ).toEqual({ agent: null, labels: ['gpu'], project: false, tracker: null });
  });

  it('is null when a runner holding the key has every label', () => {
    expect(
      waitingFor(job(['gpu'], 'codex', 7, 'linear'), [
        runner(1, ['jira', 'linear'], { labels: ['gpu'] }),
      ]),
    ).toBeNull();
  });

  it('never waits for a tracker when the project has none', () => {
    expect(waitingFor(job([], 'codex', 7), [runner(1, [])])).toBeNull();
    expect(waitingFor(job(['gpu'], 'codex', 7), [runner(1, [])])).toEqual({
      agent: null,
      labels: ['gpu'],
      project: false,
      tracker: null,
    });
  });
});
