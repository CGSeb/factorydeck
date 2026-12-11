import { type ReactElement, useCallback, useState } from 'react';
import { Outlet, Route, useMatch } from 'react-router';
import type { Period } from '../overview/types.ts';
import { PageHeader } from './components/PageHeader.tsx';
import { PeriodPills } from './components/PeriodPills.tsx';
import { KIND_PARAM } from './kind-filter.ts';
import { type LoadSkills, useSkillFilters } from './skills-api.ts';
import { SkillsPage } from './SkillsPage.tsx';
import type { LoadJobStats } from './stats-api.ts';
import { StatsJobsPage } from './StatsJobsPage.tsx';
import { StatsPage, type StatsPageProps } from './StatsPage.tsx';
import {
  NO_STATS_HEADER,
  nextStatsHeader,
  type SetStatsHeader,
  type StatsHeader,
} from './stats-header.ts';
import {
  STATS_JOBS_PATH,
  STATS_SKILLS_PATH,
  StatsViews,
} from './StatsViews.tsx';
import './components/skeleton.css';
import './stats-page.css';

const DELIVERY_PARAMS = [KIND_PARAM];
const SKILLS_PARAMS: readonly string[] = [];

function SummarySkeleton(): ReactElement {
  return (
    <span
      aria-hidden="true"
      data-summary-pending=""
      className="fd-skeleton-shape fd-skeleton-line fd-stats-summary-shape"
    />
  );
}

export function StatsLayout(): ReactElement {
  const onSkills = useMatch(STATS_SKILLS_PATH) !== null;
  const onJobs = useMatch(STATS_JOBS_PATH) !== null;
  const skills = onSkills || onJobs;
  const [filters, setFilters] = useSkillFilters(
    skills ? SKILLS_PARAMS : DELIVERY_PARAMS,
  );
  const [header, setHeader] = useState<StatsHeader>(NO_STATS_HEADER);
  const outlet: SetStatsHeader = useCallback((next: StatsHeader) => {
    setHeader((shown) => nextStatsHeader(shown, next));
  }, []);
  return (
    <div className="fd-stats">
      <PageHeader
        title="Stats"
        summary={
          header.summary ?? (header.pending ? <SummarySkeleton /> : undefined)
        }
        pending={header.pending}
        reloading={header.reloading ?? false}
        slot={
          <PeriodPills
            value={filters.period}
            onChange={(period: Period) => setFilters({ ...filters, period })}
          />
        }
        controls={
          <>
            <div className="fd-stats-views-row">
              <StatsViews />
              {header.controls}
            </div>
            {header.below}
          </>
        }
      />
      <Outlet context={outlet} />
    </div>
  );
}

export type StatsRouteProps = StatsPageProps & {
  loadSkills: LoadSkills;
  loadJobStats?: LoadJobStats | undefined;
};

export function statsRoute(props: StatsRouteProps): ReactElement {
  const { loadSkills, loadJobStats } = props;
  return (
    <Route path="stats" element={<StatsLayout />}>
      <Route index element={<StatsPage {...props} />} />
      <Route path="skills" element={<SkillsPage loadSkills={loadSkills} />} />
      {loadJobStats === undefined ? undefined : (
        <Route
          path="jobs"
          element={<StatsJobsPage loadJobStats={loadJobStats} />}
        />
      )}
    </Route>
  );
}
