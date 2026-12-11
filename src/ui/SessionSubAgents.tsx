import type { ReactElement } from 'react';
import { displayReference } from '../issues/reference.ts';
import type { SessionDetail, SubAgentSummary } from '../sessions/types.ts';
import { Panel } from './components/Panel.tsx';
import {
  SubAgentTimeline,
  type TimelineHeadings,
  type TimelineSubAgent,
} from './components/SubAgentTimeline.tsx';
import { TokenAmount } from './components/TokenAmount.tsx';
import { roleColors } from './design/palette.ts';
import {
  MISSING,
  formatCount,
  formatDateTime,
  formatDuration,
  formatTokens,
} from './format.ts';
import { IssueNumberLink } from './IssueNumberLink.tsx';
import { byStart, markText, spanLine } from './session-detail.ts';
import type { LinkScope } from './session-links.ts';
import './sessions.css';

const TIMELINE_HEADINGS: TimelineHeadings = {
  description: 'Sub-agent',
  role: 'Role',
  workItem: 'Work item',
  start: 'Started',
  duration: 'Duration',
  tokens: 'Tokens',
};

function timelineAgent(
  agent: SubAgentSummary,
  color: string,
  project: string,
  scope: LinkScope,
): TimelineSubAgent {
  const timed = agent.firstAt !== null && agent.lastAt !== null;
  return {
    id: agent.id,
    description: agent.description,
    agentType: agent.agentType,
    role: agent.role,
    color,
    firstAt: agent.firstAt,
    lastAt: agent.lastAt,
    start: timed ? formatDateTime(agent.firstAt) : MISSING,
    duration: timed ? formatDuration(agent.firstAt, agent.lastAt) : MISSING,
    workItem:
      agent.workItemReference === null
        ? null
        : {
            node: (
              <IssueNumberLink
                reference={agent.workItemReference}
                issue={agent.issue}
                kind={agent.kind}
                project={project}
                scope={scope}
              />
            ),
            text: displayReference(agent.workItemReference),
          },
    tokens: {
      value: agent.tokens,
      text: formatTokens(agent.tokens),
      node: <TokenAmount counts={agent.tokenCounts} costUsd={agent.costUsd} />,
    },
  };
}

export function SessionSubAgents({
  session,
  scope,
}: {
  session: SessionDetail;
  scope: LinkScope;
}): ReactElement {
  const agents = byStart(session.subAgents);
  const colors = roleColors(agents.map((agent) => agent.role));
  const span = { firstAt: session.firstAt, lastAt: session.lastAt };
  const line = spanLine(span);
  return (
    <Panel>
      <div className="fd-panel-head">
        <h2 className="fd-panel-heading">
          Sub-agents
          <span className="fd-session-count">{formatCount(agents.length)}</span>
        </h2>
        {line !== null && agents.length > 0 && (
          <span className="fd-session-span">{line}</span>
        )}
      </div>
      {agents.length === 0 ? (
        <p className="fd-session-empty">No sub-agents.</p>
      ) : (
        <SubAgentTimeline
          label="Sub-agents"
          session={session.id}
          span={span}
          subAgents={agents.map((agent) =>
            timelineAgent(
              agent,
              colors.get(agent.role) ?? 'var(--fd-muted)',
              session.project,
              scope,
            ),
          )}
          formatMark={markText}
          headings={TIMELINE_HEADINGS}
        />
      )}
    </Panel>
  );
}
