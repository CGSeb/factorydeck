import type { ReactElement } from 'react';
import {
  type CollectionFailure,
  type MissingToken,
  failureMessage,
} from '../git-host/types.ts';
import { projectText } from '../projects/label.ts';
import {
  type WarningMessage,
  WarningBanner,
} from './components/WarningBanner.tsx';
import { type RenderLink, renderAnchor } from './components/link.ts';

export interface FactoryBannerProps {
  failures?: CollectionFailure[];
  missingTokens?: MissingToken[];
  renderLink?: RenderLink;
}

function failureLine(failure: CollectionFailure): WarningMessage {
  const label = projectText(failure.project, failure.name);
  return {
    key: `git-host ${failure.project}`,
    text: (
      <span title={label.title}>
        {failureMessage({ ...failure, name: label.text })}
      </span>
    ),
  };
}

function missingTokenLine(
  { project, name }: MissingToken,
  renderLink: RenderLink,
): WarningMessage {
  return {
    key: `token ${project}`,
    text: (
      <span>
        No git host token for{' '}
        {renderLink({
          href: `/projects/${encodeURIComponent(project)}/integrations`,
          children: name,
        })}
        : set one in its settings.
      </span>
    ),
  };
}

export function FactoryBanner({
  failures = [],
  missingTokens = [],
  renderLink = renderAnchor,
}: FactoryBannerProps): ReactElement {
  return (
    <WarningBanner
      label="Factory configuration"
      messages={[
        ...failures.map(failureLine),
        ...missingTokens.map((row) => missingTokenLine(row, renderLink)),
      ]}
    />
  );
}
