import type { Database } from '../db/client.ts';
import { type AnswerSource, answerSource } from '../features/answers.ts';
import {
  type PullRequestSource,
  pullRequestSource,
} from '../features/pull-requests.ts';
import { githubRequest } from '../github-app/api.ts';
import {
  type GithubAppTokens,
  githubAppTokens,
} from '../github-app/service.ts';
import { roleRuleStore, workItemRuleStore } from '../roles/project-rules.ts';
import { githubAppStore } from '../server/admin-github-app-routes.ts';
import type { AdminSource } from '../server/admin-routes.ts';
import { defaultTokenStore } from '../team/default-git-host-token.ts';
import { gitHostTokenStore } from '../team/git-host-token.ts';
import { webhookStore } from '../notifications/webhook-store.ts';
import { projectStore } from '../team/projects.ts';
import { secretKey } from '../team/token-cipher.ts';
import { trackerConnectionStore } from '../trackers/connections.ts';
import { projectTrackerStore } from '../trackers/project-trackers.ts';
import type { AuthHarness } from './auth-app.ts';

export function githubAppOf(
  harness: Pick<AuthHarness, 'secretKey' | 'githubApi' | 'clock'>,
): () => GithubAppTokens {
  let made: { key: string | undefined; app: GithubAppTokens } | undefined;
  return () => {
    if (made !== undefined && made.key === harness.secretKey) return made.app;
    const app = githubAppTokens({
      secretKey: secretKey(harness.secretKey),
      request: githubRequest({
        base: 'https://api.github.test',
        transport: (call) => harness.githubApi(call),
      }),
      now: () => harness.clock,
    });
    made = { key: harness.secretKey, app };
    return app;
  };
}

export function answerSources(
  db: Database,
  harness: Pick<
    AuthHarness,
    'clock' | 'secretKey' | 'hostCliOptions' | 'linear' | 'jira' | 'githubApp'
  >,
): AnswerSource {
  const answers = () =>
    answerSource(db, {
      secretKey: secretKey(harness.secretKey),
      hostCli: harness.hostCliOptions,
      linear: (request) => harness.linear(request),
      jira: (request) => harness.jira(request),
      now: () => harness.clock,
      githubApp: harness.githubApp(),
    });
  return {
    questions: (key) => answers().questions(key),
    answer: (request, posted) => answers().answer(request, posted),
  };
}

export function pullRequestSources(
  db: Database,
  harness: Pick<
    AuthHarness,
    'clock' | 'secretKey' | 'hostCliOptions' | 'githubApp'
  >,
): PullRequestSource {
  const source = () =>
    pullRequestSource(db, {
      secretKey: secretKey(harness.secretKey),
      hostCli: harness.hostCliOptions,
      now: () => harness.clock,
      githubApp: harness.githubApp(),
    });
  return {
    pullRequest: (key) => source().pullRequest(key),
    merge: (request) => source().merge(request),
    changes: (request, posted) => source().changes(request, posted),
  };
}

export function adminSource(
  db: Database,
  harness: Pick<
    AuthHarness,
    | 'clock'
    | 'secretKey'
    | 'hostCli'
    | 'linear'
    | 'jira'
    | 'githubApp'
    | 'githubStates'
    | 'webhookSender'
  >,
): AdminSource {
  return {
    projects: projectStore(db, () => harness.clock),
    roleRules: roleRuleStore(db),
    workItemRules: workItemRuleStore(db),
    gitHostTokens: {
      secretKey: secretKey(harness.secretKey),
      store: gitHostTokenStore(db, () => harness.clock),
      run: (call) => harness.hostCli(call),
      defaults: defaultTokenStore(db, () => harness.clock),
    },
    trackers: {
      secretKey: secretKey(harness.secretKey),
      store: trackerConnectionStore(db, () => harness.clock),
      linear: (request) => harness.linear(request),
      jira: (request) => harness.jira(request),
      projects: projectTrackerStore(db, () => harness.clock),
    },
    githubApp: {
      secretKey: secretKey(harness.secretKey),
      tokens: harness.githubApp(),
      states: harness.githubStates,
      store: githubAppStore(db, () => harness.clock),
    },
    webhooks: {
      secretKey: secretKey(harness.secretKey),
      store: webhookStore(db, () => harness.clock),
      sender: harness.webhookSender,
      now: () => harness.clock,
    },
  };
}
