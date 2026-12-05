import type { ReactElement } from 'react';
import type { JobStats } from '../stats/types.ts';
import { DataTable, NUMERIC_CELL } from './components/DataTable.tsx';
import { isEnough } from './components/stats-math.ts';
import { MISSING, formatElapsed } from './format.ts';
import { jobFigures, runsEnded } from './stats-jobs-view.ts';
import { wholePercent } from './stats-view.ts';

export const NOT_ENOUGH = 'Not enough data';
const PEAK_HELP =
  'Peak at once is the most runs of a runner under way at the same moment. Runners sharing a name count together.';

export function KindsTable({ jobs }: { jobs: JobStats }): ReactElement {
  return (
    <DataTable label="Runs by kind">
      <table className="fd-stats-kinds" aria-label="By kind">
        <thead>
          <tr>
            <th scope="col">Kind</th>
            <th scope="col" className={NUMERIC_CELL}>
              Runs
            </th>
            <th scope="col" className={NUMERIC_CELL}>
              Finished
            </th>
            <th scope="col" className={NUMERIC_CELL}>
              Median duration
            </th>
          </tr>
        </thead>
        <tbody>
          {jobs.kinds.map(({ kind, counts }) => {
            const ended = runsEnded(counts);
            const figures = jobFigures(counts);
            const enough = isEnough(ended);
            return (
              <tr key={kind}>
                <th scope="row">{kind}</th>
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
              </tr>
            );
          })}
        </tbody>
      </table>
    </DataTable>
  );
}

export function RunnersTable({ jobs }: { jobs: JobStats }): ReactElement {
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
              <th scope="col" className={NUMERIC_CELL}>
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
            {jobs.runners.map((runner) => (
              <tr key={runner.name}>
                <th scope="row">{runner.name}</th>
                <td className={NUMERIC_CELL}>{runner.runs}</td>
                <td className={NUMERIC_CELL}>{formatElapsed(runner.busyMs)}</td>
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
