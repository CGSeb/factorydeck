import type { Env } from '../config/env.ts';
import { readOffsets } from '../cli-ingest/offsets.ts';
import { storeBatch } from '../cli-ingest/store-batch.ts';
import { cliConnections } from '../cli-login/connections.ts';
import { pendingLogins } from '../cli-login/pending.ts';
import type { Database } from '../db/client.ts';
import { answerSource } from '../features/answers.ts';
import { pullRequestSource } from '../features/pull-requests.ts';
import type { GithubAppTokens } from '../github-app/service.ts';
import { manifestStates } from '../github-app/states.ts';
import { roleRuleStore, workItemRuleStore } from '../roles/project-rules.ts';
import { jobStore } from '../runners/jobs.ts';
import { runnerRuns } from '../runners/protocol.ts';
import { runnerTokens } from '../runners/runner-tokens.ts';
import { runnerHeartbeats } from '../runners/store.ts';
import { teamAccounts } from '../team/accounts.ts';
import { changeStatus } from '../team/account-status.ts';
import { changeRole } from '../team/change-role.ts';
import { teamCliConnections } from '../team/cli-connections.ts';
import { defaultTokenStore } from '../team/default-git-host-token.ts';
import { gitHostTokenStore } from '../team/git-host-token.ts';
import { hostCliRunner } from '../team/host-cli.ts';
import { invitations } from '../team/invitations.ts';
import { projectStore } from '../team/projects.ts';
import { resetLinks } from '../team/reset-links.ts';
import { secretKey } from '../team/token-cipher.ts';
import { trackerConnectionStore } from '../trackers/connections.ts';
import { fetchJira } from '../trackers/jira.ts';
import { fetchLinear } from '../trackers/linear.ts';
import { projectTrackerStore } from '../trackers/project-trackers.ts';
import { defaultSender } from '../notifications/send.ts';
import { webhookStore } from '../notifications/webhook-store.ts';
import { githubAppStore } from './admin-github-app-routes.ts';
import type { AppOptions } from './app.ts';
import type { TeamSource } from './team-routes.ts';

function teamSource(db: Database): TeamSource {
  return {
    accounts: () => teamAccounts(db),
    changeRole: (request) => changeRole(db, request),
    invitations: invitations(db),
    changeStatus: (request) => changeStatus(db, request),
    resetLink: resetLinks(db).create,
    cliConnections: teamCliConnections(db, cliConnections(db)),
  };
}

export function accountSources(
  db: Database,
  env: Pick<Env, 'FACTORYDECK_SECRET_KEY'>,
  githubApp: GithubAppTokens,
): Pick<
  AppOptions,
  'team' | 'resets' | 'admin' | 'cli' | 'jobs' | 'answers' | 'pullRequests'
> {
  return {
    team: teamSource(db),
    jobs: jobStore(db),
    answers: answerSource(db, {
      secretKey: secretKey(env.FACTORYDECK_SECRET_KEY),
      githubApp,
    }),
    pullRequests: pullRequestSource(db, {
      secretKey: secretKey(env.FACTORYDECK_SECRET_KEY),
      githubApp,
    }),
    resets: resetLinks(db),
    admin: {
      projects: projectStore(db),
      roleRules: roleRuleStore(db),
      workItemRules: workItemRuleStore(db),
      gitHostTokens: {
        secretKey: secretKey(env.FACTORYDECK_SECRET_KEY),
        store: gitHostTokenStore(db),
        run: hostCliRunner(),
        defaults: defaultTokenStore(db),
      },
      trackers: {
        secretKey: secretKey(env.FACTORYDECK_SECRET_KEY),
        store: trackerConnectionStore(db),
        linear: fetchLinear(),
        jira: fetchJira(),
        projects: projectTrackerStore(db),
      },
      githubApp: {
        secretKey: secretKey(env.FACTORYDECK_SECRET_KEY),
        tokens: githubApp,
        states: manifestStates(),
        store: githubAppStore(db),
      },
      webhooks: {
        secretKey: secretKey(env.FACTORYDECK_SECRET_KEY),
        store: webhookStore(db),
        sender: defaultSender(),
      },
    },
    cli: {
      logins: pendingLogins(),
      connections: cliConnections(db),
      ingest: (batch, sender) => storeBatch(db, batch, sender),
      offsets: (fileKeys) => readOffsets(db, fileKeys),
      runners: runnerHeartbeats(db),
      runnerRuns: runnerRuns(db),
      runnerTokens: runnerTokens(db),
    },
  };
}
