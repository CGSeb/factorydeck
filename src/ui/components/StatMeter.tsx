import type { ReactElement } from 'react';
import {
  ChangeLine,
  FigureHelp,
  type StatFigureProps,
  figureParts,
} from './StatFigure.tsx';
import './stat-meter.css';

export type StatMeterProps = StatFigureProps;

export function meterFill(value: number | null): string {
  if (value === null) return '0%';
  const percent = Math.round(value * 1000) / 10;
  return `${String(Math.min(100, Math.max(0, percent)))}%`;
}

export function StatMeter(props: StatMeterProps): ReactElement {
  const { label, format, note, help } = props;
  const { shown, change, sampleText } = figureParts(props);
  return (
    <div className="fd-stat-meter">
      <span className="fd-stat-meter-head">
        <span className="fd-stat-meter-label">
          {label}
          {help === undefined ? null : <FigureHelp label={label} text={help} />}
        </span>
        <strong data-value="" className="fd-stat-meter-value">
          {shown === null ? '—' : format(shown)}
        </strong>
      </span>
      <span aria-hidden="true" className="fd-stat-meter-track">
        <span
          data-fill=""
          className="fd-stat-meter-fill"
          style={{ width: meterFill(shown) }}
        />
      </span>
      <span data-sample-row="" className="fd-stat-meter-sample-row">
        <span data-sample="" className="fd-stat-meter-sample">
          {sampleText}
        </span>
        {change === null ? null : <ChangeLine change={change} />}
      </span>
      {note === undefined ? null : (
        <span data-note="" className="fd-stat-meter-note">
          {note}
        </span>
      )}
    </div>
  );
}
