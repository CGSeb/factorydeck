import { displayReference } from '../issues/reference.ts';
import type { ReactElement } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import type { SessionDetail } from '../sessions/types.ts';
import { NO_SKILL_LABEL, type SkillUsage } from '../skills/types.ts';
import { DataTable, NUMERIC_CELL } from './components/DataTable.tsx';
import type { RenderLink } from './components/link.ts';
import { PageHeader } from './components/PageHeader.tsx';
import { Panel } from './components/Panel.tsx';
import { ProjectTag } from './components/ProjectTag.tsx';
import { AgentTag } from './components/AgentTag.tsx';
import { SessionStateBadge } from './components/SessionStateBadge.tsx';
import { SplitPage } from './components/SplitPage.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { TokenAmount } from './components/TokenAmount.tsx';
import { projectColors } from './design/palette.ts';
import { MISSING, formatCount } from './format.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { SessionAside } from './SessionAside.tsx';
import { SessionSubAgents } from './SessionSubAgents.tsx';
import { hasSkill, useSession } from './session-detail.ts';
import {
  type LinkScope,
  issueHref,
  scopeOf,
  sessionTitle,
  sessionsHref,
  skillHref,
} from './session-links.ts';
import {
  SessionAsideSkeleton,
  SessionMainSkeleton,
  SessionTitleSkeleton,
  SessionsSummarySkeleton,
} from './SessionsSkeleton.tsx';
import type { LoadSession } from './sessions-api.ts';
import { useTabItem } from './tab-title.ts';
import './sessions.css';

export interface SessionPageProps {
  loadSession: LoadSession;
}

const renderRouterLink: RenderLink = ({ href, ...props }) => (
  <Link to={href} {...props} />
);

function Skills({
  skills,
  scope,
}: {
  skills: SkillUsage[];
  scope: LinkScope;
}): ReactElement {
  return (
    <Panel>
      <div className="fd-panel-head">
        <h2 className="fd-panel-heading">Skills</h2>
      </div>
      <DataTable label="Skills">
        <table className="fd-skill-table">
          <thead>
            <tr>
              <th scope="col">Skill</th>
              <th scope="col" className={NUMERIC_CELL}>
                Launches
              </th>
              <th scope="col" className={NUMERIC_CELL}>
                Tokens
              </th>
            </tr>
          </thead>
          <tbody>
            {skills.map((row) => (
              <tr key={row.skill ?? ''}>
                <th scope="row">
                  {row.skill === null ? (
                    NO_SKILL_LABEL
                  ) : (
                    <Link
                      className="fd-session-mono"
                      to={skillHref(row.skill, scope)}
                    >
                      {row.skill}
                    </Link>
                  )}
                </th>
                <td className={NUMERIC_CELL}>
                  {row.skill === null ? MISSING : formatCount(row.launches)}
                </td>
                <td className={NUMERIC_CELL}>
                  <TokenAmount counts={row.tokenCounts} costUsd={row.costUsd} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTable>
    </Panel>
  );
}

function SessionLine({
  session,
  scope,
}: {
  session: SessionDetail;
  scope: LinkScope;
}): ReactElement {
  const colors = projectColors(session.projects.map((row) => row.project));
  return (
    <span className="fd-session-line">
      <SessionStateBadge state={session.state} />
      <AgentTag agent={session.agent} />
      <ProjectTag
        project={session.project}
        name={session.projectName}
        color={colors.get(session.project) ?? 'var(--fd-muted)'}
      />
      <span className="fd-session-mono">
        {session.gitBranches.length === 0
          ? MISSING
          : session.gitBranches.join(', ')}
      </span>
      {session.workItemReference !== null && (
        <span>
          Work item{' '}
          <Link
            to={issueHref(
              session.workItemReference,
              session.project,
              scope,
              session.kind,
            )}
          >
            {displayReference(session.workItemReference)}
          </Link>
        </span>
      )}
    </span>
  );
}

interface Back {
  label: string;
  href: string;
}

function SessionFirstLoad({ back }: { back: Back }): ReactElement {
  return (
    <div className="fd-sessions fd-session-page">
      <PageHeader
        title={<SessionTitleSkeleton />}
        back={back}
        summary={<SessionsSummarySkeleton />}
        pending
        renderLink={renderRouterLink}
      />
      <SplitPage aside={<SessionAsideSkeleton />}>
        <SessionMainSkeleton />
      </SplitPage>
    </div>
  );
}

function SessionMissing({
  back,
  message,
}: {
  back: Back;
  message: string;
}): ReactElement {
  return (
    <div className="fd-sessions fd-session-page">
      <div className="fd-page-header">
        <Link className="fd-back" to={back.href}>
          ← {back.label}
        </Link>
        <StatusLine>{message}</StatusLine>
      </div>
    </div>
  );
}

export function SessionPage({ loadSession }: SessionPageProps): ReactElement {
  const { id = '' } = useParams();
  const [searchParams] = useSearchParams();
  const scope = scopeOf(searchParams);
  const response = useSession(loadSession, id);
  useTabItem(
    response?.status === 'ok' ? sessionTitle(response.session) : undefined,
  );
  const back = { label: 'Sessions', href: sessionsHref(scope) };

  if (response === undefined) return <SessionFirstLoad back={back} />;
  if (response.status !== 'ok') {
    return (
      <SessionMissing
        back={back}
        message={
          response.status === 'not-found'
            ? 'Session not found.'
            : UNREACHABLE_MESSAGE
        }
      />
    );
  }

  const { session } = response;
  return (
    <div className="fd-sessions fd-session-page">
      <PageHeader
        title={sessionTitle(session)}
        back={back}
        summary={<SessionLine session={session} scope={scope} />}
        renderLink={renderRouterLink}
      />
      <SplitPage
        aside={
          <SessionAside
            session={session}
            project={scope.project}
            renderLink={renderRouterLink}
          />
        }
      >
        <div className="fd-session-main">
          <SessionSubAgents session={session} scope={scope} />
          {hasSkill(session.skills) && (
            <Skills skills={session.skills} scope={scope} />
          )}
        </div>
      </SplitPage>
    </div>
  );
}
