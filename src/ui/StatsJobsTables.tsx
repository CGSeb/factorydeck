import type { ReactElement } from 'react';
import type { JobStats, RunKindCounts } from '../stats/types.ts';
import { DataTable, NUMERIC_CELL } from './components/DataTable.tsx';
import { Meter } from './components/Meter.tsx';
import { isEnough } from './components/stats-math.ts';
import { MISSING, formatElapsed, formatTokens } from './format.ts';
import {
  NOT_ENOUGH,
  jobFigures,
  kindCell,
  runsEnded,
} from './stats-jobs-view.ts';
import { wholePercent } from './stats-view.ts';

const PEAK_HELP =
  'Peak at once is the most runs of a runner under way at the same moment. Runners sharing a name count together.';

const KIND_COLUMNS = [
  'Runs',
  'Finished',
  'Median duration',
  'Median wait',
  'Median tokens',
] as const;

function KindRow({ row }: { row: RunKindCounts }): ReactElement {
  const ended = runsEnded(row.counts);
  const figures = jobFigures(row.counts);
  const enough = isEnough(ended);
  return (
    <tr>
      <th scope="row">{row.kind}</th>
      <td className={NUMERIC_CELL}>{ended}</td>
      <td className={NUMERIC_CELL}>
        {!enough
          ? NOT_ENOUGH
          : figures.finished === null
            ? MISSING
            : wholePercent(figures.finished)}
      </td>
      <td className={NUMERIC_CELL}>
        {!enough
          ? NOT_ENOUGH
          : figures.median === null
            ? MISSING
            : formatElapsed(figures.median)}
      </td>
      <td className={NUMERIC_CELL}>
        {kindCell(row.medianWaitMs, row.waitRuns, formatElapsed)}
      </td>
      <td className={NUMERIC_CELL}>
        {kindCell(row.medianTokens, row.tokenRuns, formatTokens)}
      </td>
    </tr>
  );
}

export function KindsTable({ jobs }: { jobs: JobStats }): ReactElement {
  return (
    <DataTable label="Runs by kind">
      <table className="fd-stats-kinds" aria-label="By kind">
        <thead>
          <tr>
            <th scope="col">Kind</th>
            {KIND_COLUMNS.map((column) => (
              <th key={column} scope="col" className={NUMERIC_CELL}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {jobs.kinds.map((row) => (
            <KindRow key={row.kind} row={row} />
          ))}
        </tbody>
      </table>
    </DataTable>
  );
}

export function RunnersTable({ jobs }: { jobs: JobStats }): ReactElement {
  const busiest = Math.max(0, ...jobs.runners.map(({ busyMs }) => busyMs));
  return (
    <>
      <DataTable label="Runs by runner">
        <table className="fd-stats-kinds" aria-label="Runners">
          <thead>
            <tr>
              <th scope="col">Runner</th>
              <th scope="col" className={NUMERIC_CELL}>
                Runs
              </th>
              <th scope="col" className="fd-stats-busy">
                Busy time
              </th>
              <th scope="col" className={NUMERIC_CELL}>
                Failed
              </th>
              <th scope="col" className={NUMERIC_CELL}>
                Peak at once
              </th>
            </tr>
          </thead>
          <tbody>
            {jobs.runners.map((runner, index) => (
              <tr key={runner.name}>
                <th scope="row">{runner.name}</th>
                <td className={NUMERIC_CELL}>{runner.runs}</td>
                <td className="fd-stats-busy">
                  <Meter
                    value={runner.busyMs}
                    max={busiest}
                    color="var(--fd-stage-working)"
                    row={index}
                    amountWidth="88px"
                  >
                    {formatElapsed(runner.busyMs)}
                  </Meter>
                </td>
                <td className={NUMERIC_CELL}>
                  {isEnough(runner.runs)
                    ? wholePercent(runner.failed / runner.runs)
                    : NOT_ENOUGH}
                </td>
                <td className={NUMERIC_CELL}>{runner.peak}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTable>
      <p className="fd-stats-note">{PEAK_HELP}</p>
    </>
  );
}
