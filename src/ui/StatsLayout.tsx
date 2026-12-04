import { type ReactElement, useCallback, useState } from 'react';
import { Outlet, useMatch } from 'react-router';
import type { Period } from '../overview/types.ts';
import { PageHeader } from './components/PageHeader.tsx';
import { PeriodPills } from './components/PeriodPills.tsx';
import { KIND_PARAM } from './kind-filter.ts';
import { useSkillFilters } from './skills-api.ts';
import {
  NO_STATS_HEADER,
  nextStatsHeader,
  type SetStatsHeader,
  type StatsHeader,
} from './stats-header.ts';
import { STATS_SKILLS_PATH, StatsViews } from './StatsViews.tsx';
import './stats-page.css';

const DELIVERY_PARAMS = [KIND_PARAM];
const SKILLS_PARAMS: readonly string[] = [];

export function StatsLayout(): ReactElement {
  const skills = useMatch(STATS_SKILLS_PATH) !== null;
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
        summary={header.summary}
        pending={header.pending}
        slot={
          <PeriodPills
            value={filters.period}
            onChange={(period: Period) => setFilters({ ...filters, period })}
          />
        }
        controls={
          <>
            <StatsViews />
            {header.controls}
          </>
        }
      />
      <Outlet context={outlet} />
    </div>
  );
}
