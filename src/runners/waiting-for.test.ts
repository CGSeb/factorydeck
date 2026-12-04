import { describe, expect, it } from 'vitest';
import { waitingFor } from './waiting-for.ts';

const job = (runsOn: string[], agent = 'codex', projectId = 1) => ({
  agent,
  runsOn,
  projectId,
});

describe('waitingFor', () => {
  it('names the agent when no online runner reports it', () => {
    expect(
      waitingFor(job(['gpu']), [
        { id: 1, agents: ['claude-code'], labels: ['gpu'], projects: 'all' },
      ]),
    ).toEqual({ agent: 'codex', labels: [], project: false });
    expect(waitingFor(job([]), [])).toEqual({
      agent: 'codex',
      labels: [],
      project: false,
    });
  });

  it('is null when one runner reports the agent and holds every label', () => {
    expect(
      waitingFor(job(['gpu', 'linux']), [
        { id: 1, agents: ['codex'], labels: ['gpu'], projects: 'all' },
        {
          id: 2,
          agents: ['codex'],
          labels: ['arm', 'gpu', 'linux'],
          projects: 'all',
        },
      ]),
    ).toBeNull();
    expect(
      waitingFor(job([]), [
        { id: 1, agents: ['codex'], labels: [], projects: 'all' },
      ]),
    ).toBeNull();
  });

  it('lists the labels missing on the closest runner reporting the agent, sorted', () => {
    expect(
      waitingFor(job(['linux', 'gpu', 'big']), [
        { id: 1, agents: ['codex'], labels: [], projects: 'all' },
        { id: 2, agents: ['codex'], labels: ['big'], projects: 'all' },
        {
          id: 3,
          agents: ['claude-code'],
          labels: ['big', 'gpu', 'linux'],
          projects: 'all',
        },
      ]),
    ).toEqual({ agent: null, labels: ['gpu', 'linux'], project: false });
  });

  it('names what the closest runner lacks when the labels are split across runners', () => {
    expect(
      waitingFor(job(['gpu', 'linux']), [
        { id: 4, agents: ['codex'], labels: ['linux'], projects: 'all' },
        { id: 2, agents: ['codex'], labels: ['gpu'], projects: 'all' },
      ]),
    ).toEqual({ agent: null, labels: ['linux'], project: false });
  });

  it('breaks a tie with the lowest runner id', () => {
    expect(
      waitingFor(job(['a', 'b']), [
        { id: 9, agents: ['codex'], labels: ['a'], projects: 'all' },
        { id: 5, agents: ['codex'], labels: ['b'], projects: 'all' },
      ]),
    ).toEqual({ agent: null, labels: ['a'], project: false });
  });

  it('sorts in plain code-unit order and compares labels exactly', () => {
    expect(
      waitingFor(job(['b', 'B', 'a-2', 'a.1']), [
        { id: 1, agents: ['codex'], labels: ['b'], projects: 'all' },
      ]),
    ).toEqual({ agent: null, labels: ['B', 'a-2', 'a.1'], project: false });
  });
});

describe('waitingFor with the allowed projects', () => {
  it('names the project when no runner reporting the agent is allowed it', () => {
    expect(
      waitingFor(job(['gpu'], 'codex', 7), [
        { id: 1, agents: ['codex'], labels: ['gpu'], projects: [8] },
        { id: 2, agents: ['claude-code'], labels: ['gpu'], projects: [7] },
        { id: 3, agents: ['codex'], labels: [], projects: [] },
      ]),
    ).toEqual({ agent: null, labels: [], project: true });
  });

  it('still names the agent first when no online runner reports it', () => {
    expect(
      waitingFor(job([], 'codex', 7), [
        { id: 1, agents: ['claude-code'], labels: [], projects: [7] },
      ]),
    ).toEqual({ agent: 'codex', labels: [], project: false });
  });

  it('computes the missing labels among the runners allowed the project', () => {
    expect(
      waitingFor(job(['gpu', 'linux'], 'codex', 7), [
        { id: 1, agents: ['codex'], labels: ['gpu', 'linux'], projects: [8] },
        { id: 2, agents: ['codex'], labels: ['gpu'], projects: [7] },
        { id: 3, agents: ['codex'], labels: [], projects: 'all' },
      ]),
    ).toEqual({ agent: null, labels: ['linux'], project: false });
  });

  it('is null when a runner allowed the project holds every label', () => {
    expect(
      waitingFor(job(['gpu'], 'codex', 7), [
        { id: 1, agents: ['codex'], labels: ['gpu'], projects: [7, 9] },
      ]),
    ).toBeNull();
  });
});
