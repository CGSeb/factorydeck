import type { ReactElement } from 'react';
import { PageHeader } from './components/PageHeader.tsx';
import { Skeleton } from './components/Skeleton.tsx';
import { BACK_LABEL, backHref } from './job-view.ts';
import { renderRouterLink } from './Layout.tsx';
import './job-page.css';

export function JobSkeleton({
  project,
}: {
  project: string | undefined;
}): ReactElement {
  return (
    <div className="fd-job-page">
      <PageHeader
        back={{ label: BACK_LABEL, href: backHref(project) }}
        title={
          <>
            <Skeleton.Text width="min(28rem, 70%)" />
            <span className="fd-visually-hidden">{JOB_LOADING}</span>
          </>
        }
        summary={<Skeleton.Text width="min(22rem, 90%)" />}
        renderLink={renderRouterLink}
      >
        <Skeleton>
          <div className="fd-job-details">
            <div className="fd-job-life">
              {LIFE_SHAPES.map((key) => (
                <Skeleton.Card key={key} height="58px" />
              ))}
            </div>
            <div className="fd-job-facts">
              {FIGURE_SHAPES.map((key) => (
                <Skeleton.Card key={key} height="66px" />
              ))}
            </div>
          </div>
        </Skeleton>
      </PageHeader>
      <div className="fd-panel fd-job-output-block">
        <Skeleton>
          <Skeleton.Line width="6rem" />
          <Skeleton.Card height="480px" />
        </Skeleton>
      </div>
    </div>
  );
}

const JOB_LOADING = 'Job';

const LIFE_SHAPES = ['queued', 'running', 'ended'] as const;
const FIGURE_SHAPES = [
  'runner',
  'started',
  'ended',
  'duration',
  'waited',
  'tokens',
] as const;
