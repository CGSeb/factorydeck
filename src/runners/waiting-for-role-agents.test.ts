import { describe, expect, it } from 'vitest';
import { type OnlineRunner, waitingFor } from './waiting-for.ts';

const job = (runsOn: string[], agent: string) => ({
  agent,
  roleAgents: [] as string[],
  runsOn,
  projectId: 1,
  tracker: null,
});

describe('waitingFor with role agents', () => {
  const online = (
    id: number,
    agents: string[],
    extra: Partial<OnlineRunner> = {},
  ): OnlineRunner => ({
    id,
    agents,
    labels: [],
    trackers: [],
    projects: 'all',
    ...extra,
  });
  const example = (runsOn: string[] = []) => ({
    ...job(runsOn, 'claude-code'),
    roleAgents: ['claude-code', 'codex'],
  });

  it('waits for the first agent that leaves no runner offering every agent before it', () => {
    const waiting = (agent: string) => ({
      agent,
      labels: [],
      project: false,
      tracker: null,
    });
    expect(waitingFor(example(), [])).toEqual(waiting('claude-code'));
    expect(
      waitingFor(example(), [online(1, ['claude-code']), online(2, ['codex'])]),
    ).toEqual(waiting('codex'));
    expect(waitingFor(example(), [online(1, ['codex'])])).toEqual(
      waiting('claude-code'),
    );
    expect(
      waitingFor(example(), [online(1, ['codex', 'claude-code'])]),
    ).toBeNull();
  });

  it('checks the project, tracker and labels on the runners offering every agent', () => {
    expect(
      waitingFor(example(['gpu']), [
        online(1, ['claude-code'], { labels: ['gpu'] }),
        online(2, ['claude-code', 'codex']),
      ]),
    ).toEqual({ agent: null, labels: ['gpu'], project: false, tracker: null });
    expect(
      waitingFor(example(), [
        online(1, ['claude-code']),
        online(2, ['claude-code', 'codex'], { projects: [9] }),
      ]),
    ).toEqual({ agent: null, labels: [], project: true, tracker: null });
  });

  it('requires only the job agent for a legacy job', () => {
    expect(
      waitingFor(job([], 'claude-code'), [online(1, ['claude-code'])]),
    ).toBeNull();
  });
});
