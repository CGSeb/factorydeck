import { describe, expect, it } from 'vitest';
import type { Clock } from './deadline.ts';
import type { JiraTransport } from './jira.ts';
import {
  JIRA_TOO_MANY_REQUESTS,
  JiraReadFailure,
  jiraClient,
  jiraReadFailure,
  jiraRefused,
} from './jira-client.ts';

const CREDENTIALS = {
  site: 'https://example.atlassian.net',
  email: 'demo@example.com',
  token: 'jira_api_demo_factorydeck',
};

const answered: JiraTransport = () =>
  Promise.resolve({ status: 200, headers: {}, body: '{"key":"ABC"}' });

describe('a Jira client', () => {
  it('gives up on a request after 30 seconds, as Jira did not answer', async () => {
    const limits: number[] = [];
    let elapse: () => void = () => undefined;
    const clock: Clock = (ms) => {
      limits.push(ms);
      return {
        elapsed: new Promise((resolve) => {
          elapse = resolve;
        }),
        clear: () => undefined,
      };
    };
    let aborted = false;
    const hanging: JiraTransport = ({ signal }) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          aborted = true;
          reject(new Error('aborted'));
        });
        elapse();
      });
    const client = jiraClient({
      transport: hanging,
      credentials: CREDENTIALS,
      clock,
    });
    await expect(
      client.read({ method: 'GET', path: '/rest/api/3/project/ABC' }),
    ).rejects.toThrow(new JiraReadFailure('Jira did not answer.'));
    expect(limits).toEqual([30_000]);
    expect(aborted).toBe(true);
  });

  it('sends at most its limit of requests, then fails without sending', async () => {
    let sent = 0;
    const client = jiraClient({
      transport: (request) => {
        sent += 1;
        return answered(request);
      },
      credentials: CREDENTIALS,
      limit: 2,
    });
    const read = () =>
      client.read({ method: 'GET', path: '/rest/api/3/project/ABC' });
    await expect(read()).resolves.toEqual({ key: 'ABC' });
    await expect(read()).resolves.toEqual({ key: 'ABC' });
    await expect(read()).rejects.toThrow(JIRA_TOO_MANY_REQUESTS);
    expect(sent).toBe(2);
  });

  it('reads 404 as the missing project only where the request says so', () => {
    const notFound = {
      status: 404,
      headers: {},
      body: '{"errorMessages":["No project."]}',
    };
    expect(
      jiraReadFailure(
        notFound,
        'Jira has no project ABC that this account can read.',
      ),
    ).toBe('Jira has no project ABC that this account can read.');
    expect(jiraReadFailure(notFound)).toBe(
      'Jira refused the request: No project.',
    );
    expect(
      jiraReadFailure({ status: 204, headers: {}, body: '' }),
    ).toBeUndefined();
    expect(jiraReadFailure({ status: 500, headers: {}, body: '' })).toBe(
      'Jira did not answer.',
    );
    expect(jiraReadFailure({ status: 302, headers: {}, body: '' })).toBe(
      'Jira refused the request: HTTP 302.',
    );
  });
});

describe('jiraRefused', () => {
  it('ends the message with one full stop', () => {
    expect(jiraRefused('Field is required...')).toBe(
      'Jira refused the request: Field is required.',
    );
    expect(jiraRefused('...')).toBe('Jira refused the request: .');
  });

  it('keeps a long run of dots that a character ends', () => {
    const message = `${'.'.repeat(10_000)}x`;
    expect(jiraRefused(message)).toBe(`Jira refused the request: ${message}.`);
  });
});
