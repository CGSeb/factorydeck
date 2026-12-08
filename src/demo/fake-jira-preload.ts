import { DEMO_JIRA, fakeJira } from './fake-jira.ts';
import { withFakeJira } from './fake-jira-fetch.ts';

globalThis.fetch = withFakeJira(globalThis.fetch, fakeJira(DEMO_JIRA));
