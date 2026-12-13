import { type ReactElement, useId } from 'react';
import type { FoldToggle } from './components/fold-toggle.ts';
import { Icon } from './components/Icon.tsx';
import type { Cells } from './rules-rows.ts';
import type { RuleColumn } from './RuleRowView.tsx';
import './components/controls.css';
import './projects.css';

export const BUILT_IN_RULES = 'Built-in rules';

export interface BuiltInRulesProps<F extends string> {
  fold: FoldToggle;
  columns: readonly RuleColumn<F>[];
  rules: readonly Cells<F>[];
}

function BuiltInTable<F extends string>({
  id,
  labelledBy,
  columns,
  rules,
}: {
  id: string;
  labelledBy: string;
  columns: readonly RuleColumn<F>[];
  rules: readonly Cells<F>[];
}): ReactElement {
  return (
    <div className="fd-table-scroll">
      <table
        id={id}
        className="fd-rules-table fd-built-in-table"
        aria-labelledby={labelledBy}
      >
        <thead>
          <tr>
            {columns.map(({ field, label }) => (
              <th key={field} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rules.map((cells, index) => (
            <tr key={index}>
              {columns.map(({ field, pattern }) => (
                <td
                  key={field}
                  className="fd-rule-cell"
                  data-pattern={pattern === true ? 'true' : undefined}
                >
                  {cells[field]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BuiltInRules<F extends string>({
  fold,
  columns,
  rules,
}: BuiltInRulesProps<F>): ReactElement {
  const buttonId = useId();
  const tableId = useId();
  const closing = fold.phase === 'closing';
  return (
    <div className="fd-built-in-rules">
      <button
        type="button"
        id={buttonId}
        className="fd-control fd-cli-guide-button fd-built-in-toggle"
        aria-expanded={fold.open}
        aria-controls={fold.open ? tableId : undefined}
        onClick={fold.toggle}
      >
        <Icon name="chevron" size={14} className="fd-built-in-chevron" />
        {BUILT_IN_RULES}
      </button>
      {(fold.open || closing) && (
        <div
          className="fd-built-in-fold"
          data-fold={fold.phase === 'still' ? undefined : fold.phase}
          aria-hidden={closing || undefined}
          inert={closing}
        >
          <div className="fd-built-in-fold-inner">
            <BuiltInTable
              id={tableId}
              labelledBy={buttonId}
              columns={columns}
              rules={rules}
            />
          </div>
        </div>
      )}
    </div>
  );
}
