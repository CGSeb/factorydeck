import { describe, expect, it } from 'vitest';
import {
  DEMO_JIRA,
  DEMO_JIRA_EMAIL,
  DEMO_JIRA_SITE,
  DEMO_JIRA_TOKEN,
  FAKE_JIRA_HANG,
  fakeJira,
} from '../demo/fake-jira.ts';
import type { Clock } from './deadline.ts';
import type { JiraRequest } from './jira.ts';
import { readJiraOptions } from './jira-options.ts';
import { readJiraStatuses } from './jira-project.ts';

const CREDENTIALS = {
  site: DEMO_JIRA_SITE,
  email: DEMO_JIRA_EMAIL,
  token: DEMO_JIRA_TOKEN,
};

const UNREACHABLE = {
  status: 'unreachable',
  error: 'TRACKER_UNREACHABLE',
  message: 'Jira did not answer.',
};

function firedClock(): {
  clock: Clock;
  delays: number[];
  fire: () => void;
} {
  const delays: number[] = [];
  const pending: (() => void)[] = [];
  const clock: Clock = (ms) => {
    delays.push(ms);
    return {
      elapsed: new Promise<void>((resolve) => {
        pending.push(resolve);
      }),
      clear: () => undefined,
    };
  };
  return {
    clock,
    delays,
    fire: () => {
      for (const resolve of pending.splice(0)) resolve();
    },
  };
}

function hanging(path: string) {
  const sent: JiraRequest[] = [];
  const fake = fakeJira({ ...DEMO_JIRA, answers: { [path]: FAKE_JIRA_HANG } });
  return {
    sent,
    transport: (request: JiraRequest) => {
      sent.push(request);
      return fake(request);
    },
  };
}

async function untilSent(sent: JiraRequest[], path: string): Promise<void> {
  while (!sent.some((request) => request.path === path)) {
    await Promise.resolve();
  }
}

describe('Jira project reads', () => {
  it('answers unreachable when the statuses do not come within 10 seconds', async () => {
    const path = '/rest/api/3/project/ABC/statuses';
    const { sent, transport } = hanging(path);
    const { clock, delays, fire } = firedClock();
    const read = readJiraStatuses(
      { transport, credentials: CREDENTIALS, clock },
      'abc',
    );
    await untilSent(sent, path);
    fire();
    expect(await read).toEqual(UNREACHABLE);
    expect(delays).toEqual([10_000]);
    expect(sent[0]?.signal?.aborted).toBe(true);
  });

  it('answers unreachable when a page of the options does not come within 10 seconds', async () => {
    const path = '/rest/api/3/label';
    const { sent, transport } = hanging(path);
    const { clock, delays, fire } = firedClock();
    const read = readJiraOptions(
      { transport, credentials: CREDENTIALS, clock },
      'ABC',
    );
    await untilSent(sent, path);
    fire();
    expect(await read).toEqual(UNREACHABLE);
    expect(delays.every((ms) => ms === 10_000)).toBe(true);
    expect(sent.map(({ path: sentPath }) => sentPath)).toEqual([
      '/rest/api/3/project/search',
      path,
    ]);
  });

  it('URL-encodes the project key of the statuses', async () => {
    const sent: JiraRequest[] = [];
    await readJiraStatuses(
      {
        transport: (request) => {
          sent.push(request);
          return Promise.resolve({ status: 404, headers: {}, body: '' });
        },
        credentials: CREDENTIALS,
      },
      'a/b',
    );
    expect(sent[0]?.path).toBe('/rest/api/3/project/A%2FB/statuses');
  });
});
