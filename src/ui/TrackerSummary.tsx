import { Fragment, type ReactElement } from 'react';
import { formatDateTime } from './format.ts';
import type {
  OptionsLoad,
  ProjectTracker,
  ProjectTrackerFactory,
} from './project-tracker-api.ts';
import {
  ANY,
  CONNECTION_KEY,
  JIRA_CREDENTIALS,
  JIRA_PROJECT,
  type StateLine,
  factoryValues,
  missingIn,
  missingWarning,
  optionsFailed,
  teamLine,
  trackerKind,
  unclosedLead,
  unclosedMore,
  unclosedTail,
  unclosedWarning,
} from './project-tracker-view.ts';
import type { TrackerKind } from '../trackers/connection-types.ts';
import { formatAddedDate } from './projects-view.ts';
import './projects.css';

function OwnKey({ tracker }: { tracker: ProjectTracker }): ReactElement {
  const own = tracker.ownToken;
  if (own === null) return <>{CONNECTION_KEY}</>;
  return (
    <>
      Own key set on{' '}
      <time dateTime={own.setAt} title={formatDateTime(own.setAt)}>
        {formatAddedDate(own.setAt)}
      </time>
      {own.setBy === null ? '' : ` by ${own.setBy.name}`}
    </>
  );
}

export function ConnectionLines({
  tracker,
  connection,
}: {
  tracker: ProjectTracker;
  connection: string;
}): ReactElement {
  if (trackerKind(tracker) === 'jira') {
    return (
      <dl className="fd-summary-list fd-tracker-lines">
        <dt>Connection</dt>
        <dd>{connection}</dd>
        <dt>{JIRA_PROJECT}</dt>
        <dd>{teamLine(tracker)}</dd>
        <dt>Label</dt>
        <dd>{tracker.label ?? ANY}</dd>
        <dt>Credentials</dt>
        <dd>{JIRA_CREDENTIALS}</dd>
      </dl>
    );
  }
  return (
    <dl className="fd-summary-list fd-tracker-lines">
      <dt>Connection</dt>
      <dd>{connection}</dd>
      <dt>Team</dt>
      <dd>{teamLine(tracker)}</dd>
      <dt>Linear project</dt>
      <dd>{tracker.project?.name ?? ANY}</dd>
      <dt>Label</dt>
      <dd>{tracker.label ?? ANY}</dd>
      <dt>Key</dt>
      <dd>
        <OwnKey tracker={tracker} />
      </dd>
    </dl>
  );
}

export function FactoryBlock({
  factory,
  lines,
  team,
  options,
  kind = 'linear',
}: {
  factory: ProjectTrackerFactory;
  lines: readonly StateLine[];
  team: string;
  options: OptionsLoad | undefined;
  kind?: TrackerKind | undefined;
}): ReactElement {
  const missing = missingWarning(lines, team, kind);
  return (
    <>
      <dl className="fd-summary-list fd-tracker-lines">
        {factoryValues(factory, kind).map(({ term, value }) => (
          <Fragment key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
      <ul className="fd-tracker-states">
        {lines.map(({ key, text, missing }) => (
          <li key={key}>
            {text}
            {missing && (
              <span className="fd-tracker-missing"> · {missingIn(team)}</span>
            )}
          </li>
        ))}
      </ul>
      {options?.status === 'failed' && (
        <p className="fd-tracker-warning">
          {optionsFailed(options.message, kind)}
        </p>
      )}
      {missing !== undefined && <p className="fd-tracker-warning">{missing}</p>}
    </>
  );
}

export function UnclosedLine({
  tracker,
}: {
  tracker: ProjectTracker;
}): ReactElement | undefined {
  const warning = unclosedWarning(tracker);
  if (warning === undefined) return undefined;
  return (
    <p className="fd-tracker-warning fd-tracker-unclosed">
      {unclosedLead(warning)}
      {warning.keys.map(({ key, href }, index) => (
        <Fragment key={key}>
          {index > 0 && ', '}
          <a href={href} target="_blank" rel="noreferrer">
            {key}
          </a>
        </Fragment>
      ))}
      {unclosedMore(warning)}
      {unclosedTail(warning)}
    </p>
  );
}
