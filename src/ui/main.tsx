import { issueBuilder } from './build-api.ts';
import '@fontsource-variable/albert-sans';
import './design/tokens.css';
import './design/theme-dark.css';
import './design/motion.css';
import { createRoot } from 'react-dom/client';
import { RouterProvider, createBrowserRouter } from 'react-router';
import { App } from './App.tsx';
import {
  authStateLoader,
  managerSetup,
  meLoader,
  pageLeaver,
  signInSender,
  signOuter,
} from './auth-api.ts';
import { authGate } from './auth-gate.ts';
import { bugsLoader } from './bugs-api.ts';
import { cliLoginDecider, cliLoginReader } from './cli-api.ts';
import {
  cliConnectionDisconnecter,
  cliConnectionsLoader,
} from './cli-connections-api.ts';
import { factoryLoader } from './factory-api.ts';
import { featureLoader, featuresLoader } from './features-api.ts';
import {
  frictionReportLoader,
  frictionReportMarker,
  frictionsLoader,
} from './frictions-api.ts';
import { occurrencesLoader, outputLoader } from './occurrences-api.ts';
import { collectionLoader, collectionRefresher } from './git-host-api.ts';
import {
  defaultTokenRemover,
  defaultTokenSaver,
  defaultTokensLoader,
} from './default-tokens-api.ts';
import { githubAppSources } from './github-app-api.ts';
import { tokenRemover, tokenSaver } from './git-host-token-api.ts';
import { overviewLoader } from './overview-api.ts';
import {
  changesAsker,
  pullRequestMerger,
  pullRequestReader,
} from './pull-request-api.ts';
import { questionsAnswerer, questionsReader } from './questions-api.ts';
import { rolesLoader } from './roles-api.ts';
import { jobsLoader } from './jobs-api.ts';
import {
  jobCanceller,
  jobLoader,
  jobRerunner,
  runEventsLoader,
} from './job-api.ts';
import {
  runnerProjectsSaver,
  runnerTokenProjectsSaver,
  teamProjectsLoader,
} from './runner-projects-api.ts';
import { runnerRemover, runnersLoader } from './runners-api.ts';
import {
  runnerTokenCreator,
  runnerTokenRevoker,
  runnerTokensLoader,
} from './runner-tokens-api.ts';
import { sessionLoader, sessionsLoader } from './sessions-api.ts';
import { sidebarLoader } from './sidebar-api.ts';
import { skillLoader, skillsLoader } from './skills-api.ts';
import {
  autonomyLoader,
  bugStatsLoader,
  flowLoader,
  jobStatsLoader,
  qualityLoader,
  waitingLoader,
} from './stats-api.ts';
import { roleChanger } from './role-change-api.ts';
import {
  invitationAccepter,
  invitationActions,
  invitationReader,
  invitationsLoader,
} from './invitations-api.ts';
import { resetLinkCreator, resetReader, resetSaver } from './reset-api.ts';
import { teamLoader, withInvitations } from './team-api.ts';
import { teamCliActions } from './team-cli-api.ts';
import { automationSaver } from './automation-api.ts';
import { webhookSources } from './webhooks-api.ts';
import {
  projectAdder,
  projectRemover,
  projectSaver,
  projectsLoader,
} from './projects-api.ts';
import {
  trackerAdder,
  trackerRemover,
  trackerSaver,
  trackersLoader,
} from './trackers-api.ts';
import {
  gitHostTrackerSetter,
  projectTrackerLoader,
  trackerOptionsLoader,
} from './project-tracker-api.ts';
import { projectTrackerSaver } from './project-tracker-save.ts';
import { activeChanger } from './account-status-api.ts';
import { roleRulesLoader, roleRulesSaver } from './role-rules-api.ts';
import {
  workItemRulesLoader,
  workItemRulesSaver,
} from './work-item-rules-api.ts';

const gate = authGate();
const loadOverview = overviewLoader(gate.fetch);
const loadSessions = sessionsLoader(gate.fetch);
const loadSession = sessionLoader(gate.fetch);
const loadSkills = skillsLoader(gate.fetch);
const loadSkill = skillLoader(gate.fetch);
const loadRoles = rolesLoader(gate.fetch);
const loadFeatures = featuresLoader(gate.fetch);
const loadFeature = featureLoader(gate.fetch);
const loadBugs = bugsLoader(gate.fetch);
const loadFactory = factoryLoader(gate.fetch);
const loadCollection = collectionLoader(gate.fetch);
const refreshCollection = collectionRefresher(gate.fetch);
const loadAutonomy = autonomyLoader(gate.fetch);
const loadQuality = qualityLoader(gate.fetch);
const loadFrictions = frictionsLoader(gate.fetch);
const loadOccurrences = occurrencesLoader(gate.fetch);
const loadOutput = outputLoader(gate.fetch);
const loadFlow = flowLoader(gate.fetch);
const loadBugStats = bugStatsLoader(gate.fetch);
const loadJobStats = jobStatsLoader(gate.fetch);
const loadWaiting = waitingLoader(gate.fetch);
const loadSidebar = sidebarLoader(gate.fetch);
const loadAuthState = authStateLoader();
const setupManager = managerSetup();
const loadMe = meLoader();
const signOut = signOuter();
const leavePage = pageLeaver();
const changeRole = roleChanger(gate.fetch);
const loadTeam = withInvitations(
  teamLoader(gate.fetch),
  invitationsLoader(gate.fetch),
);
const manageInvitations = invitationActions(gate.fetch);
const readInvitation = invitationReader();
const acceptInvitation = invitationAccepter();
const changeActive = activeChanger(gate.fetch);
const createResetLink = resetLinkCreator(gate.fetch);
const cliActions = teamCliActions(gate.fetch);
const readReset = resetReader();
const saveReset = resetSaver();
const signIn = signInSender();
const readCliLogin = cliLoginReader(gate.fetch);
const decideCliLogin = cliLoginDecider(gate.fetch);
const loadReport = frictionReportLoader(gate.fetch);
const markReport = frictionReportMarker(gate.fetch);
const loadProjects = projectsLoader(gate.fetch);
const addProject = projectAdder(gate.fetch);
const saveProject = projectSaver(gate.fetch);
const removeProject = projectRemover(gate.fetch);
const loadTrackers = trackersLoader(gate.fetch);
const addTracker = trackerAdder(gate.fetch);
const saveTracker = trackerSaver(gate.fetch);
const removeTracker = trackerRemover(gate.fetch);
const loadProjectTracker = projectTrackerLoader(gate.fetch);
const loadTrackerOptions = trackerOptionsLoader(gate.fetch);
const switchToGitHost = gitHostTrackerSetter(gate.fetch);
const saveProjectTracker = projectTrackerSaver(gate.fetch);
const loadRoleRules = roleRulesLoader(gate.fetch);
const saveRoleRules = roleRulesSaver(gate.fetch);
const loadWorkItemRules = workItemRulesLoader(gate.fetch);
const saveWorkItemRules = workItemRulesSaver(gate.fetch);
const saveToken = tokenSaver(gate.fetch);
const saveAutomation = automationSaver(gate.fetch);
const removeToken = tokenRemover(gate.fetch);
const loadDefaultTokens = defaultTokensLoader(gate.fetch);
const saveDefaultToken = defaultTokenSaver(gate.fetch);
const removeDefaultToken = defaultTokenRemover(gate.fetch);
const githubApp = githubAppSources(gate.fetch);
const webhooks = webhookSources(gate.fetch);
const loadCliConnections = cliConnectionsLoader(gate.fetch);
const disconnectCliConnection = cliConnectionDisconnecter(gate.fetch);
const loadJobs = jobsLoader(gate.fetch);
const loadJob = jobLoader(gate.fetch);
const loadRunEvents = runEventsLoader(gate.fetch);
const cancelJob = jobCanceller(gate.fetch);
const rerunJob = jobRerunner(gate.fetch);
const buildIssue = issueBuilder(gate.fetch);
const questions = {
  readQuestions: questionsReader(gate.fetch),
  answerQuestions: questionsAnswerer(gate.fetch),
};
const pullRequests = {
  readPullRequest: pullRequestReader(gate.fetch),
  mergePullRequest: pullRequestMerger(gate.fetch),
  askForChanges: changesAsker(gate.fetch),
};
const loadRunners = runnersLoader(gate.fetch);
const removeRunner = runnerRemover(gate.fetch);
const runnerTokens = {
  loadTokens: runnerTokensLoader(gate.fetch),
  createToken: runnerTokenCreator(gate.fetch),
  revokeToken: runnerTokenRevoker(gate.fetch),
  loadProjects: teamProjectsLoader(gate.fetch),
  saveTokenProjects: runnerTokenProjectsSaver(gate.fetch),
  saveRunnerProjects: runnerProjectsSaver(gate.fetch),
};
const root = document.querySelector('#root');
if (root) {
  const app = (
    <App
      loadOverview={loadOverview}
      loadSessions={loadSessions}
      loadSession={loadSession}
      loadSkills={loadSkills}
      loadSkill={loadSkill}
      loadRoles={loadRoles}
      loadFeatures={loadFeatures}
      loadFeature={loadFeature}
      buildIssue={buildIssue}
      questions={questions}
      pullRequests={pullRequests}
      loadBugs={loadBugs}
      loadFactory={loadFactory}
      loadCollection={loadCollection}
      refreshCollection={refreshCollection}
      loadAutonomy={loadAutonomy}
      loadQuality={loadQuality}
      loadFrictions={loadFrictions}
      loadOccurrences={loadOccurrences}
      loadOutput={loadOutput}
      loadFlow={loadFlow}
      loadBugStats={loadBugStats}
      loadJobStats={loadJobStats}
      loadWaiting={loadWaiting}
      loadSidebar={loadSidebar}
      loadAuthState={loadAuthState}
      setupManager={setupManager}
      loadMe={loadMe}
      signOut={signOut}
      leavePage={leavePage}
      loadTeam={loadTeam}
      changeRole={changeRole}
      invitationActions={manageInvitations}
      readInvitation={readInvitation}
      acceptInvitation={acceptInvitation}
      changeActive={changeActive}
      createResetLink={createResetLink}
      cliActions={cliActions}
      readReset={readReset}
      saveReset={saveReset}
      loadReport={loadReport}
      markReport={markReport}
      loadProjects={loadProjects}
      addProject={addProject}
      saveProject={saveProject}
      removeProject={removeProject}
      loadTrackers={loadTrackers}
      addTracker={addTracker}
      saveTracker={saveTracker}
      removeTracker={removeTracker}
      loadRoleRules={loadRoleRules}
      saveRoleRules={saveRoleRules}
      loadWorkItemRules={loadWorkItemRules}
      saveWorkItemRules={saveWorkItemRules}
      saveToken={saveToken}
      removeToken={removeToken}
      loadDefaultTokens={loadDefaultTokens}
      saveDefaultToken={saveDefaultToken}
      removeDefaultToken={removeDefaultToken}
      {...githubApp}
      saveAutomation={saveAutomation}
      {...webhooks}
      loadProjectTracker={loadProjectTracker}
      loadTrackerOptions={loadTrackerOptions}
      switchToGitHost={switchToGitHost}
      saveProjectTracker={saveProjectTracker}
      loadCliConnections={loadCliConnections}
      disconnectCliConnection={disconnectCliConnection}
      loadJobs={loadJobs}
      loadJob={loadJob}
      loadRunEvents={loadRunEvents}
      cancelJob={cancelJob}
      rerunJob={rerunJob}
      loadRunners={loadRunners}
      removeRunner={removeRunner}
      runnerTokens={runnerTokens}
      signIn={signIn}
      readCliLogin={readCliLogin}
      decideCliLogin={decideCliLogin}
      sessionGate={gate}
    />
  );
  const router = createBrowserRouter([{ path: '*', element: app }]);
  createRoot(root).render(<RouterProvider router={router} />);
}
