import { describe, expect, it, vi } from 'vitest';
import { checkJiraCredentials, fetchJira } from '../trackers/jira.ts';
import {
  DEMO_JIRA,
  DEMO_JIRA_EMAIL,
  DEMO_JIRA_SITE,
  DEMO_JIRA_TOKEN,
  fakeJira,
} from './fake-jira.ts';
import { withFakeJira } from './fake-jira-fetch.ts';

describe('withFakeJira', () => {
  it('answers every Atlassian site from the fake and leaves every other address alone', async () => {
    const realFetch = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response('elsewhere')),
    );
    const faked = withFakeJira(realFetch, fakeJira(DEMO_JIRA));
    vi.stubGlobal('fetch', faked);
    try {
      const transport = fetchJira();
      const credentials = {
        site: DEMO_JIRA_SITE,
        email: DEMO_JIRA_EMAIL,
        token: DEMO_JIRA_TOKEN,
      };
      expect(await checkJiraCredentials(transport, credentials, 'OPS')).toEqual(
        { status: 'ok' },
      );
      expect(
        await checkJiraCredentials(
          transport,
          { ...credentials, token: 'wrong' },
          'OPS',
        ),
      ).toMatchObject({ error: 'BAD_TOKEN' });
      expect(
        await checkJiraCredentials(
          transport,
          { ...credentials, site: 'https://acme.atlassian.net' },
          'OPS',
        ),
      ).toMatchObject({ error: 'TRACKER_UNREACHABLE' });
      expect(
        await checkJiraCredentials(transport, credentials, 'NOPE'),
      ).toMatchObject({ error: 'NO_TEAM' });
      expect(realFetch).not.toHaveBeenCalled();
      expect(await (await faked('http://127.0.0.1:1/health')).text()).toBe(
        'elsewhere',
      );
      expect(realFetch).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
