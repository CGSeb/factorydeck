import type { ReactElement } from 'react';
import { Panel } from './components/Panel.tsx';
import { StatusLine } from './components/StatusLine.tsx';
import { useReportChanged } from './leave-guard.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { SAVED, SAVING } from './project-settings-form.ts';
import type { ListedProject } from './projects-api.ts';
import { noLongerThere } from './projects-view.ts';
import type { LoadRules, SaveRules } from './rules-api.ts';
import { useFocusTarget } from './rules-dom.ts';
import { type RulesForm, type RulesKind, useRulesForm } from './rules-form.ts';
import { type RuleRow, SAVE_RULES } from './rules-rows.ts';
import { type RuleColumn, RuleRowView } from './RuleRowView.tsx';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import { Answer } from './components/Answer.tsx';

export type { RuleColumn };
import './components/controls.css';
import './setup-page.css';
import './projects.css';

export interface RulesSectionProps<Rule, F extends string> {
  heading: string;
  kind: RulesKind<Rule, F>;
  columns: readonly RuleColumn<F>[];
  noRule: string;
  project: ListedProject;
  loadRules: LoadRules<Rule>;
  saveRules: SaveRules<Rule, F>;
  onChanged?: ((changed: boolean) => void) | undefined;
  reload?: number | undefined;
}

const LOADING = 'Loading…';

function RulesTable<Rule, F extends string>({
  rows,
  columns,
  noRule,
  form,
}: {
  rows: RuleRow<F>[];
  columns: readonly RuleColumn<F>[];
  noRule: string;
  form: RulesForm<Rule, F>;
}): ReactElement {
  if (rows.length === 0) return <StatusLine>{noRule}</StatusLine>;
  return (
    <div className="fd-table-scroll">
      <table className="fd-rules-table">
        <thead>
          <tr>
            {columns.map(({ field, label }) => (
              <th key={field} scope="col">
                {label}
              </th>
            ))}
            <th scope="col">
              <span className="fd-visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <RuleRowView
              key={row.key}
              row={row}
              index={index}
              count={rows.length}
              columns={columns}
              errors={form.errors.rows[row.key]}
              form={form}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RulesEditButtons({
  onAdd,
  onReset,
}: {
  onAdd: () => void;
  onReset: () => void;
}): ReactElement {
  return (
    <div className="fd-rules-edit">
      <button
        type="button"
        className="fd-control fd-dialog-button"
        data-control="add"
        onClick={onAdd}
      >
        Add rule
      </button>
      <button
        type="button"
        className="fd-control fd-dialog-button"
        onClick={onReset}
      >
        Reset to defaults
      </button>
    </div>
  );
}

function RulesEditor<Rule, F extends string>({
  rows,
  columns,
  noRule,
  form,
}: {
  rows: RuleRow<F>[];
  columns: readonly RuleColumn<F>[];
  noRule: string;
  form: RulesForm<Rule, F>;
}): ReactElement {
  const target = useFocusTarget(form.focus);
  return (
    <form
      ref={target}
      className="fd-rules-form"
      noValidate
      aria-busy={form.saving}
      onSubmit={(event) => void form.submit(event)}
    >
      <RulesTable rows={rows} columns={columns} noRule={noRule} form={form} />
      <RulesEditButtons onAdd={form.add} onReset={form.reset} />
      <Answer className="fd-setup-error" text={form.errors.section} />
      <div className="fd-project-settings-actions">
        <button
          type="submit"
          className="fd-control fd-dialog-button"
          data-primary="true"
          disabled={form.saving || !form.changed}
        >
          <ButtonLabel
            label={SAVE_RULES}
            waitingLabel={SAVING}
            waiting={form.saving}
          />
        </button>
        <Answer
          as="span"
          className="fd-project-settings-saved"
          role="status"
          text={form.saved ? SAVED : ''}
        />
      </div>
    </form>
  );
}

function SectionBody<Rule, F extends string>({
  project,
  columns,
  noRule,
  form,
}: {
  project: ListedProject;
  columns: readonly RuleColumn<F>[];
  noRule: string;
  form: RulesForm<Rule, F>;
}): ReactElement {
  if (form.rows !== undefined && (form.changed || form.view?.status === 'ok')) {
    return (
      <RulesEditor
        rows={form.rows}
        columns={columns}
        noRule={noRule}
        form={form}
      />
    );
  }
  if (form.view?.status === 'unreachable') {
    return <StatusLine>{UNREACHABLE_MESSAGE}</StatusLine>;
  }
  if (form.view?.status === 'missing') {
    return <StatusLine>{noLongerThere(project.name)}</StatusLine>;
  }
  return <StatusLine>{LOADING}</StatusLine>;
}

export function RulesSection<Rule, F extends string>({
  heading,
  kind,
  columns,
  noRule,
  project,
  loadRules,
  saveRules,
  onChanged,
  reload,
}: RulesSectionProps<Rule, F>): ReactElement {
  const form = useRulesForm(kind, project, {
    loadRules,
    saveRules,
    reload,
  });
  useReportChanged(form.changed, onChanged);
  return (
    <Panel heading={heading}>
      <SectionBody
        project={project}
        columns={columns}
        noRule={noRule}
        form={form}
      />
    </Panel>
  );
}
