import type { ReactElement } from 'react';
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router';
import {
  type Account,
  type LoadAuthState,
  type LoadMe,
  type SetupManager,
  type SignIn,
  type SignOut,
} from './auth-api.ts';
import type { SessionGate } from './auth-gate.ts';
import type { BuildIssue } from './build-api.ts';
import { signInThenRead, useAccountView, useAuthPhase } from './auth-phase.ts';
import type { LoadBugs } from './bugs-api.ts';
import { BugsPage } from './BugsPage.tsx';
import { type CliRouteSources, cliRoute } from './CliPage.tsx';
import {
  type CliConnectionsSources,
  cliConnectionsRoute,
} from './CliConnectionsPage.tsx';
import type { LoadFactory } from './factory-api.ts';
import type { IssueKind } from '../git-host/kind.ts';
import { FeaturePage } from './FeaturePage.tsx';
import type { LoadFeature, LoadFeatures } from './features-api.ts';
import { FeaturesPage } from './FeaturesPage.tsx';
import type { LoadFrictions, LoadReport } from './frictions-api.ts';
import type { LoadOccurrences, LoadOutput } from './occurrences-api.ts';
import { FrictionsPage } from './FrictionsPage.tsx';
import type { LoadCollection, RefreshCollection } from './git-host-api.ts';
import type {
  AcceptInvitation,
  InvitationActions,
  ReadInvitation,
} from './invitations-api.ts';
import { inviteScreen } from './InvitePage.tsx';
import { Layout } from './Layout.tsx';
import type { LoadOverview } from './overview-api.ts';
import type { PullRequestSources } from './pull-request-api.ts';
import type { QuestionsSources } from './questions-api.ts';
import { OverviewPage } from './OverviewPage.tsx';
import type { LoadRoles } from './roles-api.ts';
import { type RunnersSources, runnersRoute } from './RunnersPage.tsx';
import { type JobsSources, jobsRoute } from './JobsPage.tsx';
import { type JobSources, jobRoute } from './JobPage.tsx';
import { type SignedInProps, signedInProps } from './app-signed-in.ts';
import type { CreateResetLink, ReadReset, SaveReset } from './reset-api.ts';
import { resetScreen } from './ResetPage.tsx';
import { SetupPage } from './SetupPage.tsx';
import { nextOf, signInPath } from './sign-in-next.ts';
import { SignInPage } from './SignInPage.tsx';
import { UnreachableScreen } from './UnreachableScreen.tsx';
import type { LoadSession, LoadSessions } from './sessions-api.ts';
import { SessionPage } from './SessionPage.tsx';
import { SessionsPage } from './SessionsPage.tsx';
import type { LoadSidebar } from './sidebar-api.ts';
import type { LoadSkill, LoadSkills } from './skills-api.ts';
import { SkillPage } from './SkillPage.tsx';
import { SkillsPage } from './SkillsPage.tsx';
import type {
  LoadAutonomy,
  LoadBugStats,
  LoadFlow,
  LoadQuality,
  LoadWaiting,
} from './stats-api.ts';
import { StatsLayout } from './StatsLayout.tsx';
import { MOVED_PAGES } from './moved-pages.ts';
import { StatsPage } from './StatsPage.tsx';
import { type TeamSources, teamRoute } from './TeamPage.tsx';
import { type ProjectsSources, projectsRoute } from './ProjectsPage.tsx';

export interface AppProps
  extends CliRouteSources, CliConnectionsSources, TeamSources, ProjectsSources {
  loadOverview: LoadOverview;
  loadSessions: LoadSessions;
  loadSession: LoadSession;
  loadSkills: LoadSkills;
  loadSkill: LoadSkill;
  loadRoles: LoadRoles;
  loadFeatures: LoadFeatures;
  loadFeature: LoadFeature;
  buildIssue?: BuildIssue | undefined;
  questions?: QuestionsSources | undefined;
  pullRequests?: PullRequestSources | undefined;
  loadBugs: LoadBugs;
  loadFactory: LoadFactory;
  loadCollection: LoadCollection;
  refreshCollection: RefreshCollection;
  loadAutonomy: LoadAutonomy;
  loadQuality: LoadQuality;
  loadFrictions: LoadFrictions;
  loadOccurrences: LoadOccurrences;
  loadOutput: LoadOutput;
  loadFlow: LoadFlow;
  loadBugStats: LoadBugStats;
  loadWaiting: LoadWaiting;
  loadJobs?: JobsSources['loadJobs'];
  loadJob?: JobSources['loadJob'];
  loadRunEvents?: JobSources['loadRunEvents'];
  cancelJob?: JobSources['cancelJob'];
  rerunJob?: JobSources['rerunJob'];
  loadRunners?: RunnersSources['loadRunners'];
  removeRunner?: RunnersSources['removeRunner'];
  runnerTokens?: RunnersSources['runnerTokens'];
  loadSidebar?: LoadSidebar | undefined;
  loadReport?: LoadReport | undefined;
  markReport?: LoadReport | undefined;
  loadAuthState?: LoadAuthState | undefined;
  setupManager?: SetupManager | undefined;
  loadMe?: LoadMe | undefined;
  signIn?: SignIn | undefined;
  sessionGate?: SessionGate | undefined;
  signOut?: SignOut | undefined;
  leavePage?: ((path: string) => void) | undefined;
  invitationActions?: InvitationActions | undefined;
  readInvitation?: ReadInvitation | undefined;
  acceptInvitation?: AcceptInvitation | undefined;
  createResetLink?: CreateResetLink | undefined;
  readReset?: ReadReset | undefined;
  saveReset?: SaveReset | undefined;
}

function RedirectToSignIn(): ReactElement {
  const { pathname, search, hash } = useLocation();
  return <Navigate to={signInPath(`${pathname}${search}${hash}`)} replace />;
}

function SignedInRedirect(): ReactElement {
  const { search } = useLocation();
  return <Navigate to={nextOf(search)} replace />;
}

function SignInRoutes({
  signIn,
  loadMe,
  sessionGate,
  onAccount,
}: {
  signIn: SignIn;
  loadMe: LoadMe | undefined;
  sessionGate: SessionGate | undefined;
  onAccount: (account: Account) => void;
}): ReactElement {
  const navigate = useNavigate();
  const { search } = useLocation();
  const send = signInThenRead(signIn, loadMe, sessionGate);
  return (
    <Routes>
      <Route
        path="sign-in"
        element={
          <SignInPage
            signIn={send}
            onSignedIn={(account) => {
              onAccount(account);
              void navigate(nextOf(search), { replace: true });
            }}
          />
        }
      />
      <Route path="*" element={<RedirectToSignIn />} />
    </Routes>
  );
}

export function App(props: AppProps): ReactElement | null {
  const { setupManager, signIn, loadMe, sessionGate } = props;
  const [phase, setPhase, retry] = useAuthPhase(props);
  const view = useAccountView(loadMe, phase, () =>
    setPhase({ name: 'signed-out' }),
  );
  const navigate = useNavigate();
  const { pathname } = useLocation();
  function openHome(account?: Account): void {
    setPhase({ name: 'ready', account });
    void navigate('/', { replace: true });
  }
  const reset = resetScreen(props, pathname, openHome);
  if (reset !== undefined) return reset;
  if (phase.name === 'checking') return null;
  const invite = inviteScreen(pathname, phase, props, () => openHome());
  if (invite !== undefined) return invite;
  if (phase.name === 'unreachable') {
    return (
      <UnreachableScreen
        message={phase.message}
        retrying={phase.retrying}
        onRetry={retry}
      />
    );
  }
  if (phase.name === 'signed-out' && signIn !== undefined) {
    return (
      <SignInRoutes
        signIn={signIn}
        loadMe={loadMe}
        sessionGate={sessionGate}
        onAccount={(account) => setPhase({ name: 'ready', account })}
      />
    );
  }
  if (phase.name === 'setup' && setupManager !== undefined) {
    return (
      <Routes>
        <Route
          path="setup"
          element={
            <SetupPage
              setupManager={setupManager}
              onCreated={() => openHome()}
            />
          }
        />
        <Route path="*" element={<Navigate to="/setup" replace />} />
      </Routes>
    );
  }
  return <DashboardRoutes {...props} {...signedInProps(view, props)} />;
}

const SIGNED_IN_REDIRECTS = (
  <>
    <Route path="setup" element={<Navigate to="/" replace />} />
    <Route path="sign-in" element={<SignedInRedirect />} />
  </>
);

function issuePageRoute(
  kind: IssueKind,
  {
    loadFeature,
    buildIssue,
    questions,
    pullRequests,
  }: Pick<
    AppProps,
    'loadFeature' | 'buildIssue' | 'questions' | 'pullRequests'
  >,
): ReactElement {
  return (
    <Route
      path={`${kind === 'bug' ? 'bugs' : 'features'}/:number`}
      element={
        <FeaturePage
          loadFeature={loadFeature}
          kind={kind}
          buildIssue={buildIssue}
          questions={questions}
          pullRequests={pullRequests}
        />
      }
    />
  );
}

function DashboardRoutes(props: AppProps & SignedInProps): ReactElement {
  const { loadSessions, loadSession, loadSkills, loadSkill, loadFeatures } =
    props;
  return (
    <Routes>
      <Route element={<Layout {...props} />}>
        <Route index element={<OverviewPage {...props} />} />
        <Route
          path="features"
          element={<FeaturesPage loadFeatures={loadFeatures} />}
        />
        {issuePageRoute('feature', props)}
        <Route path="bugs" element={<BugsPage {...props} />} />
        {issuePageRoute('bug', props)}
        <Route path="stats" element={<StatsLayout />}>
          <Route index element={<StatsPage {...props} />} />
          <Route
            path="skills"
            element={<SkillsPage loadSkills={loadSkills} />}
          />
        </Route>
        <Route
          path="stats/skills/:name"
          element={<SkillPage loadSkill={loadSkill} />}
        />
        <Route path="frictions" element={<FrictionsPage {...props} />} />
        <Route
          path="sessions"
          element={<SessionsPage loadSessions={loadSessions} />}
        />
        <Route
          path="sessions/:id"
          element={<SessionPage loadSession={loadSession} />}
        />
        {jobsRoute(props)}
        {jobRoute(props)}
        {runnersRoute(props)}
        {teamRoute(props)}
        {projectsRoute(props)}
        {cliConnectionsRoute(props)}
      </Route>
      {cliRoute(props)}
      {SIGNED_IN_REDIRECTS}
      {MOVED_PAGES}
    </Routes>
  );
}
