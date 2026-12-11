import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { staggerStyle } from '../design/motion.ts';
import { MISSING } from '../format.ts';
import { agentName, byStart } from '../session-detail.ts';
import { visuallyHidden } from './chart-math.ts';
import { GROW_CLASS, resizing } from './chart-motion.ts';
import {
  chartTooltip,
  chartTooltipValue,
  useHoverAnchor,
} from './chart-tooltip.ts';
import {
  MIN_BAR_PX,
  type Placement,
  type TimelineSpan,
  placement,
  markPosition,
  timeMarks,
  useEasing,
} from './sub-agent-timeline.ts';
import './sub-agent-timeline.css';

export type { TimelineSpan } from './sub-agent-timeline.ts';

export interface TimelineValue {
  node: ReactNode;
  text: string;
}

export interface TimelineSubAgent {
  id: string;
  description: string;
  agentType: string;
  role: string;
  color: string;
  firstAt: string | null;
  lastAt: string | null;
  start: string;
  duration: string;
  workItem: TimelineValue | null;
  tokens: TimelineValue & { value: number };
}

export interface TimelineHeadings {
  description: string;
  role: string;
  workItem: string;
  start: string;
  duration: string;
  tokens: string;
}

export interface SubAgentTimelineProps {
  label: string;
  session: string;
  span: TimelineSpan;
  subAgents: readonly TimelineSubAgent[];
  formatMark: (at: string, withDay: boolean) => string;
  headings: TimelineHeadings;
}

interface Hovered {
  id: string;
  x: number;
  top: number;
}

const tooltip: CSSProperties = {
  ...chartTooltip,
  position: 'fixed',
  maxWidth: 'min(320px, calc(100vw - 32px))',
  whiteSpace: 'normal',
  overflowWrap: 'anywhere',
  transform: 'translate(-50%, calc(-100% - var(--fd-space-2)))',
};

function barStyle(
  place: Exclude<Placement, { kind: 'empty' }>,
  color: string,
  index: number,
  easing: boolean,
): CSSProperties {
  const min = `${String(MIN_BAR_PX)}px`;
  return {
    ...staggerStyle(index),
    left: `${String(place.left)}%`,
    width: place.kind === 'mark' ? min : `${String(place.width)}%`,
    minWidth: min,
    background: color,
    transition: easing ? resizing('left', 'width') : 'none',
  };
}

function Track({
  agent,
  span,
  index,
  easing,
}: {
  agent: TimelineSubAgent;
  span: TimelineSpan;
  index: number;
  easing: boolean;
}): ReactElement {
  const place = placement(agent, span);
  return (
    <span data-track="" aria-hidden="true" className="fd-subagents-track">
      <span className="fd-subagents-lane">
        {place.kind === 'empty' ? null : (
          <span
            data-bar={place.kind}
            className={`fd-subagents-bar ${GROW_CLASS}`}
            style={barStyle(place, agent.color, index, easing)}
          />
        )}
      </span>
    </span>
  );
}

function Line({
  agent,
  span,
  index,
  easing,
  onHover,
}: {
  agent: TimelineSubAgent;
  span: TimelineSpan;
  index: number;
  easing: boolean;
  onHover: (hovered: Hovered | null) => void;
}): ReactElement {
  return (
    <li data-line={agent.id} className="fd-subagents-line">
      <span className="fd-subagents-text">
        <strong
          data-name=""
          className="fd-subagents-name"
          onPointerEnter={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            onHover({
              id: agent.id,
              x: box.left + box.width / 2,
              top: box.top,
            });
          }}
          onPointerLeave={() => {
            onHover(null);
          }}
        >
          {agentName(agent)}
        </strong>
        <span data-meta="" className="fd-subagents-meta">
          {agent.role} · {agent.workItem?.node ?? MISSING} · {agent.start} ·{' '}
          {agent.duration}
        </span>
      </span>
      <Track agent={agent} span={span} index={index} easing={easing} />
      <span data-tokens="" className="fd-subagents-tokens">
        {agent.tokens.node}
      </span>
    </li>
  );
}

function HiddenTable({
  label,
  headings,
  agents,
}: {
  label: string;
  headings: TimelineHeadings;
  agents: readonly TimelineSubAgent[];
}): ReactElement {
  return (
    <div style={visuallyHidden}>
      <table aria-label={label}>
        <thead>
          <tr>
            <th scope="col">{headings.description}</th>
            <th scope="col">{headings.role}</th>
            <th scope="col">{headings.workItem}</th>
            <th scope="col">{headings.start}</th>
            <th scope="col">{headings.duration}</th>
            <th scope="col">{headings.tokens}</th>
          </tr>
        </thead>
        <tbody>
          {agents.map((agent) => (
            <tr key={agent.id}>
              <th scope="row">{agentName(agent)}</th>
              <td>{agent.role}</td>
              <td>{agent.workItem?.text ?? MISSING}</td>
              <td>{agent.start}</td>
              <td>{agent.duration}</td>
              <td>{agent.tokens.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Marks({ marks }: { marks: readonly string[] }): ReactElement {
  return (
    <div data-marks="" aria-hidden="true" className="fd-subagents-marks">
      {marks.map((mark, index) => {
        const position = markPosition(index, marks.length);
        return (
          <span
            key={index}
            data-time-mark=""
            style={{
              position: 'absolute',
              left: position.left,
              transform: `translateX(${position.shift})`,
            }}
          >
            {mark}
          </span>
        );
      })}
    </div>
  );
}

function Timeline({
  label,
  span,
  subAgents,
  formatMark,
  headings,
}: Omit<SubAgentTimelineProps, 'session'>): ReactElement {
  const agents = byStart(subAgents);
  const easing = useEasing(
    span,
    agents.map((agent) => ({ ...agent, tokens: agent.tokens.value })),
  );
  const [hovered, setHovered] = useHoverAnchor<Hovered>();
  const shown = agents.find((agent) => agent.id === hovered?.id);
  return (
    <div role="group" aria-label={label} className="fd-subagents">
      <div className="fd-subagents-grid">
        <Marks marks={timeMarks(span, formatMark)} />
        <ul className="fd-subagents-lines">
          {agents.map((agent, index) => (
            <Line
              key={agent.id}
              agent={agent}
              span={span}
              index={index}
              easing={easing.has(agent.id)}
              onHover={setHovered}
            />
          ))}
        </ul>
      </div>
      {hovered !== null && shown !== undefined ? (
        <span
          data-tooltip=""
          aria-hidden="true"
          style={{ ...tooltip, left: hovered.x, top: hovered.top }}
        >
          <span style={chartTooltipValue}>{agentName(shown)}</span>
        </span>
      ) : null}
      <HiddenTable label={label} headings={headings} agents={agents} />
    </div>
  );
}

export function SubAgentTimeline({
  session,
  ...props
}: SubAgentTimelineProps): ReactElement | null {
  if (props.subAgents.length === 0) return null;
  return <Timeline key={session} {...props} />;
}
