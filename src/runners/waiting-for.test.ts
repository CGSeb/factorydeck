import { describe, expect, it } from 'vitest';
import { waitingFor } from './waiting-for.ts';

const job = (runsOn: string[], agent = 'codex') => ({ agent, runsOn });

describe('waitingFor', () => {
  it('names the agent when no online runner reports it', () => {
    expect(
      waitingFor(job(['gpu']), [
        { id: 1, agents: ['claude-code'], labels: ['gpu'] },
      ]),
    ).toEqual({ agent: 'codex', labels: [] });
    expect(waitingFor(job([]), [])).toEqual({ agent: 'codex', labels: [] });
  });

  it('is null when one runner reports the agent and holds every label', () => {
    expect(
      waitingFor(job(['gpu', 'linux']), [
        { id: 1, agents: ['codex'], labels: ['gpu'] },
        { id: 2, agents: ['codex'], labels: ['arm', 'gpu', 'linux'] },
      ]),
    ).toBeNull();
    expect(
      waitingFor(job([]), [{ id: 1, agents: ['codex'], labels: [] }]),
    ).toBeNull();
  });

  it('lists the labels missing on the closest runner reporting the agent, sorted', () => {
    expect(
      waitingFor(job(['linux', 'gpu', 'big']), [
        { id: 1, agents: ['codex'], labels: [] },
        { id: 2, agents: ['codex'], labels: ['big'] },
        { id: 3, agents: ['claude-code'], labels: ['big', 'gpu', 'linux'] },
      ]),
    ).toEqual({ agent: null, labels: ['gpu', 'linux'] });
  });

  it('names what the closest runner lacks when the labels are split across runners', () => {
    expect(
      waitingFor(job(['gpu', 'linux']), [
        { id: 4, agents: ['codex'], labels: ['linux'] },
        { id: 2, agents: ['codex'], labels: ['gpu'] },
      ]),
    ).toEqual({ agent: null, labels: ['linux'] });
  });

  it('breaks a tie with the lowest runner id', () => {
    expect(
      waitingFor(job(['a', 'b']), [
        { id: 9, agents: ['codex'], labels: ['a'] },
        { id: 5, agents: ['codex'], labels: ['b'] },
      ]),
    ).toEqual({ agent: null, labels: ['a'] });
  });

  it('sorts in plain code-unit order and compares labels exactly', () => {
    expect(
      waitingFor(job(['b', 'B', 'a-2', 'a.1']), [
        { id: 1, agents: ['codex'], labels: ['b'] },
      ]),
    ).toEqual({ agent: null, labels: ['B', 'a-2', 'a.1'] });
  });
});
