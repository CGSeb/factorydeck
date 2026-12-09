import { fakeJira } from './fake-jira.ts';
import {
  FAKE_JIRA_FILE,
  fakeJiraFile,
  withFakeJira,
} from './fake-jira-fetch.ts';
import { demoJira } from './jira-demo.ts';

const file = process.env[FAKE_JIRA_FILE];

globalThis.fetch = withFakeJira(
  globalThis.fetch,
  file === undefined || file === ''
    ? fakeJira(demoJira(new Date()))
    : fakeJiraFile(file),
);
