import type { ReactElement } from 'react';
import { Link } from 'react-router';
import type {
  ContextPeaks,
  FrictionKind,
  FrictionStats,
  IssueFrictionRow,
  RoleFrictionRow,
} from '../frictions/types.ts';
import type { Period } from '../overview/types.ts';
import { NUMERIC_CELL } from './components/DataTable.tsx';
import { Meter } from './components/Meter.tsx';
import { Panel } from './components/Panel.tsx';
import { ProjectTag } from './components/ProjectTag.tsx';
import { RangeStrip } from './components/RangeStrip.tsx';
import { RoleTag } from './components/RoleTag.tsx';
import { StageBadge } from './components/StageBadge.tsx';
import { StatFigure } from './components/StatFigure.tsx';
import { projectColors, roleColors } from './design/palette.ts';
import { MISSING, formatCount } from './format.ts';
import {
  THREAD_NOUN,
  compactTokens,
  compactedText,
  frictionRoleColors,
  issueText,
  mainKindText,
  peakLabel,
  perThreadText,
} from './frictions-view.ts';
import { PagedTable } from './PagedTable.tsx';
import { type LinkScope, issueHref, sessionHref } from './session-links.ts';
import { comparisonText } from './stats-view.ts';

export const ROLES_TITLE = 'By role';
export const ISSUES_TITLE = 'Issues with the most frictions';
export const PEAKS_TITLE = 'Context peaks';

function Numeric({ label }: { label: string }): ReactElement {
  return (
    <th scope="col" className={NUMERIC_CELL}>
      {label}
    </th>
  );
}

export function RoleFrictionTable({
  rows,
  colors = roleColors(rows.map((row) => row.role)),
}: {
  rows: readonly RoleFrictionRow[];
  colors?: ReadonlyMap<string, string>;
}): ReactElement {
  const largest = Math.max(0, ...rows.map((row) => row.perThread));
  return (
    <PagedTable
      title={ROLES_TITLE}
      rows={rows}
      paged={false}
      className="fd-friction-table fd-friction-roles"
      head={
        <>
          <th scope="col">Role</th>
          <Numeric label="Threads" />
          <Numeric label="Frictions" />
          <th scope="col" className="fd-friction-meter-col">
            Per thread
          </th>
          <th scope="col">Main kind</th>
        </>
      }
      renderRow={(row, index) => (
        <tr key={row.role}>
          <th scope="row">
            <RoleTag
              role={row.role}
              color={colors.get(row.role) ?? 'var(--fd-line)'}
            />
          </th>
          <td className={NUMERIC_CELL}>{formatCount(row.threads)}</td>
          <td className={NUMERIC_CELL}>{formatCount(row.frictions)}</td>
          <td>
            <Meter
              value={row.perThread}
              max={largest}
              color={colors.get(row.role) ?? 'var(--fd-line)'}
              row={index}
            >
              {perThreadText(row.perThread)}
            </Meter>
          </td>
          <td>{mainKindText(row.mainKind)}</td>
        </tr>
      )}
    />
  );
}

export interface IssueFrictionTableProps {
  rows: readonly IssueFrictionRow[];
  scope: LinkScope;
  projects: readonly string[];
}

export function IssueFrictionTable({
  rows,
  scope,
  projects,
}: IssueFrictionTableProps): ReactElement {
  const showProject = scope.project === undefined;
  const colors = projectColors([...projects]);
  return (
    <PagedTable
      title={ISSUES_TITLE}
      rows={rows}
      className="fd-friction-table-wide fd-friction-issues"
      head={
        <>
          <th scope="col">Issue</th>
          {showProject && <th scope="col">Project</th>}
          <th scope="col">Stage</th>
          <Numeric label="Frictions" />
          <Numeric label="Repeated failures" />
        </>
      }
      renderRow={(row) => {
        const text = issueText(row.reference, row.issue);
        return (
          <tr key={`${row.project} ${row.reference}`}>
            <th scope="row">
              <Link
                className="fd-friction-issue"
                to={issueHref(row.reference, row.project, scope)}
                title={text}
              >
                {text}
              </Link>
            </th>
            {showProject && (
              <td>
                <ProjectTag
                  project={row.project}
                  name={row.projectName}
                  color={colors.get(row.project) ?? 'var(--fd-muted)'}
                />
              </td>
            )}
            <td>
              {row.stage === null ? MISSING : <StageBadge stage={row.stage} />}
            </td>
            <td className={NUMERIC_CELL}>{formatCount(row.frictions)}</td>
            <td className={NUMERIC_CELL}>{formatCount(row.repeated)}</td>
          </tr>
        );
      }}
    />
  );
}

export function ContextPeaksPanel({
  context,
  scope,
  period,
}: {
  context: ContextPeaks;
  scope: LinkScope;
  period: Period;
}): ReactElement {
  const comparison = comparisonText(period);
  const { previous } = context;
  return (
    <Panel heading={PEAKS_TITLE}>
      <div className="fd-friction-peaks">
        <StatFigure
          label="Median context peak"
          value={context.medianPeak}
          format={compactTokens}
          kind="amount"
          n={context.threads.length}
          noun={THREAD_NOUN}
          better="lower"
          {...(comparison === undefined || previous === undefined
            ? {}
            : {
                previous: previous.medianPeak,
                previousN: previous.threads,
                comparison,
              })}
        />
        <p className="fd-friction-note">
          {compactedText(context.compacted, context.threads.length)}
        </p>
      </div>
      <RangeStrip
        label="Context peak by thread"
        items={context.threads.map((thread) => ({
          label: peakLabel(thread),
          value: thread.peak,
          href: sessionHref(thread.sessionId, scope),
        }))}
        format={compactTokens}
      />
    </Panel>
  );
}

export interface FrictionBreakdownProps {
  stats: FrictionStats;
  kind: FrictionKind | undefined;
  scope: LinkScope;
  period: Period;
  withTables: boolean;
}

export function FrictionBreakdown({
  stats,
  kind,
  scope,
  period,
  withTables,
}: FrictionBreakdownProps): ReactElement {
  return (
    <>
      {withTables && (stats.role === null || stats.issues.length > 0) && (
        <div className="fd-friction-tables">
          {stats.role === null && (
            <RoleFrictionTable
              rows={stats.roles}
              colors={frictionRoleColors(stats)}
            />
          )}
          {stats.issues.length > 0 && (
            <IssueFrictionTable
              rows={stats.issues}
              scope={scope}
              projects={stats.projects.map((option) => option.project)}
            />
          )}
        </div>
      )}
      {kind === undefined && (
        <ContextPeaksPanel
          context={stats.context}
          scope={scope}
          period={period}
        />
      )}
    </>
  );
}
