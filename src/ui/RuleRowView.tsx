import { type ReactElement, useId } from 'react';
import { Select } from './components/Select.tsx';
import { errorProps } from './invite-dialog-state.ts';
import type { RulesForm } from './rules-form.ts';
import type { RowErrors, RuleRow } from './rules-rows.ts';

export interface RuleColumn<F extends string> {
  field: F;
  label: string;
  pattern?: boolean;
  options?: readonly string[];
}

const MOVES: readonly {
  by: -1 | 1;
  control: 'up' | 'down';
  label: string;
  glyph: string;
}[] = [
  { by: -1, control: 'up', label: 'up', glyph: '↑' },
  { by: 1, control: 'down', label: 'down', glyph: '↓' },
];

function RuleCell<F extends string>({
  id,
  column,
  label,
  value,
  error,
  onChange,
}: {
  id: string;
  column: RuleColumn<F>;
  label: string;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
}): ReactElement {
  const shared = {
    id,
    className: 'fd-rule-input',
    'data-control': column.field,
    'aria-label': label,
    value,
    ...errorProps(id, error),
  };
  return (
    <td className="fd-rule-cell">
      {column.options === undefined ? (
        <input
          {...shared}
          data-pattern={column.pattern === true ? 'true' : undefined}
          type="text"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            onChange(event.currentTarget.value);
          }}
        />
      ) : (
        <Select
          id={id}
          size="cell"
          ariaLabel={label}
          dataControl={column.field}
          value={value}
          options={column.options.map((option) => ({
            value: option,
            label: option,
          }))}
          invalid={error !== undefined}
          describedBy={shared['aria-describedby']}
          onChange={onChange}
        />
      )}
      <p id={`${id}-error`} className="fd-setup-error" role="alert">
        {error}
      </p>
    </td>
  );
}

function RuleButtons<Rule, F extends string>({
  index,
  count,
  form,
}: {
  index: number;
  count: number;
  form: RulesForm<Rule, F>;
}): ReactElement {
  return (
    <td className="fd-rule-actions">
      <div className="fd-rule-buttons">
        {MOVES.map(({ by, control, label, glyph }) => (
          <button
            key={control}
            type="button"
            className="fd-control fd-rule-button"
            data-control={control}
            aria-label={`Move rule ${String(index + 1)} ${label}`}
            title={`Move ${label}`}
            disabled={by === -1 ? index === 0 : index === count - 1}
            onClick={() => {
              form.move(index, by);
            }}
          >
            {glyph}
          </button>
        ))}
        <button
          type="button"
          className="fd-control fd-rule-button"
          data-control="delete"
          aria-label={`Delete rule ${String(index + 1)}`}
          onClick={() => {
            form.remove(index);
          }}
        >
          Delete
        </button>
      </div>
    </td>
  );
}

export function RuleRowView<Rule, F extends string>({
  row,
  index,
  count,
  columns,
  errors,
  form,
}: {
  row: RuleRow<F>;
  index: number;
  count: number;
  columns: readonly RuleColumn<F>[];
  errors: RowErrors<F> | undefined;
  form: RulesForm<Rule, F>;
}): ReactElement {
  const id = useId();
  return (
    <tr>
      {columns.map((column) => (
        <RuleCell
          key={column.field}
          id={`${id}-${column.field}`}
          column={column}
          label={`${column.label} of rule ${String(index + 1)}`}
          value={row[column.field]}
          error={errors?.[column.field]}
          onChange={(value) => {
            form.change(index, column.field, value);
          }}
        />
      ))}
      <RuleButtons index={index} count={count} form={form} />
    </tr>
  );
}
