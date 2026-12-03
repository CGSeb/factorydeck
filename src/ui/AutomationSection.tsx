import {
  type ReactElement,
  type Ref,
  type RefObject,
  useId,
  useRef,
} from 'react';
import { Panel } from './components/Panel.tsx';
import {
  AUTOMATION,
  type AutomationForm,
  BUILD_FEATURES,
  FIX_BUGS,
  JOBS_LABEL,
  LABELS_HINT,
  LABELS_LABEL,
  MILESTONE_HINT,
  MILESTONE_LABEL,
  NO_RUNNER,
  SAVE_AUTOMATION,
  jobsHint,
  milestoneOptions,
  showsNoRunner,
  useAutomationForm,
} from './automation-form.ts';
import {
  CheckField,
  FieldText,
  TextField,
  described,
} from './automation-fields.tsx';
import { useReportChanged } from './leave-guard.ts';
import { SAVED, SAVING } from './project-settings-form.ts';
import type { SaveAutomation } from './automation-api.ts';
import type { ListedProject } from './projects-api.ts';
import './invitations.css';
import './projects.css';
import './setup-page.css';

export interface AutomationSectionProps {
  project: ListedProject;
  saveAutomation: SaveAutomation;
  onSaved: (project: ListedProject) => void;
  onChanged?: ((changed: boolean) => void) | undefined;
}

function MilestoneField({
  id,
  project,
  form,
  select,
}: {
  id: string;
  project: ListedProject;
  form: AutomationForm;
  select: Ref<HTMLSelectElement>;
}): ReactElement {
  const fieldId = `${id}-milestone`;
  const error = form.errors.milestone;
  return (
    <div className="fd-setup-field">
      <label htmlFor={fieldId}>{MILESTONE_LABEL}</label>
      <select
        ref={select}
        id={fieldId}
        name="milestone"
        className="fd-invite-select"
        value={form.values.milestone}
        {...described(fieldId, error, true)}
        onChange={(event) => {
          form.change('milestone', event.currentTarget.value);
        }}
      >
        {milestoneOptions(project.automation.milestone, project.milestones).map(
          (option, index) => (
            <option
              key={`${String(index)}-${option.value}`}
              value={option.value}
            >
              {option.label}
            </option>
          ),
        )}
      </select>
      <FieldText id={fieldId} hint={MILESTONE_HINT} error={error} />
    </div>
  );
}

function AutomationActions({ form }: { form: AutomationForm }): ReactElement {
  return (
    <>
      <div className="fd-project-settings-actions">
        <button
          type="submit"
          className="fd-control fd-dialog-button"
          data-primary="true"
          disabled={form.saving || !form.changed}
        >
          {form.saving ? SAVING : SAVE_AUTOMATION}
        </button>
        <span className="fd-project-settings-saved" role="status">
          {form.saved ? SAVED : ''}
        </span>
      </div>
      <p className="fd-setup-error fd-project-settings-missing" role="alert">
        {form.errors.form}
      </p>
    </>
  );
}

function Switches({
  id,
  project,
  form,
  inputs,
}: {
  id: string;
  project: ListedProject;
  form: AutomationForm;
  inputs: Refs;
}): ReactElement {
  return (
    <>
      <CheckField
        id={`${id}-autoBuild`}
        label={BUILD_FEATURES}
        checked={form.values.autoBuild}
        error={form.errors.autoBuild}
        input={inputs.autoBuild}
        onChange={(checked) => {
          form.change('autoBuild', checked);
        }}
      />
      <CheckField
        id={`${id}-autoFix`}
        label={FIX_BUGS}
        checked={form.values.autoFix}
        error={form.errors.autoFix}
        input={inputs.autoFix}
        onChange={(checked) => {
          form.change('autoFix', checked);
        }}
      />
      {showsNoRunner(project.automation) && (
        <p className="fd-automation-warning">{NO_RUNNER}</p>
      )}
    </>
  );
}

function JobFields({
  id,
  project,
  form,
  inputs,
}: {
  id: string;
  project: ListedProject;
  form: AutomationForm;
  inputs: Refs;
}): ReactElement {
  return (
    <>
      <TextField
        id={`${id}-maxRunning`}
        name="maxRunning"
        label={JOBS_LABEL}
        hint={jobsHint(project.automation.parallelWorkers)}
        value={form.values.maxRunning}
        error={form.errors.maxRunning}
        numeric
        input={inputs.maxRunning}
        onChange={(value) => {
          form.change('maxRunning', value);
        }}
      />
      <TextField
        id={`${id}-runnerLabels`}
        name="runnerLabels"
        label={LABELS_LABEL}
        hint={LABELS_HINT}
        value={form.values.runnerLabels}
        error={form.errors.runnerLabels}
        numeric={false}
        input={inputs.runnerLabels}
        onChange={(value) => {
          form.change('runnerLabels', value);
        }}
      />
    </>
  );
}

interface Refs {
  autoBuild: RefObject<HTMLInputElement | null>;
  autoFix: RefObject<HTMLInputElement | null>;
  milestone: RefObject<HTMLSelectElement | null>;
  maxRunning: RefObject<HTMLInputElement | null>;
  runnerLabels: RefObject<HTMLInputElement | null>;
}

export function AutomationSection({
  project,
  saveAutomation,
  onSaved,
  onChanged,
}: AutomationSectionProps): ReactElement {
  const id = useId();
  const inputs: Refs = {
    autoBuild: useRef<HTMLInputElement | null>(null),
    autoFix: useRef<HTMLInputElement | null>(null),
    milestone: useRef<HTMLSelectElement | null>(null),
    maxRunning: useRef<HTMLInputElement | null>(null),
    runnerLabels: useRef<HTMLInputElement | null>(null),
  };
  const form = useAutomationForm(project, saveAutomation, onSaved, inputs);
  useReportChanged(form.changed, onChanged);
  return (
    <Panel heading={AUTOMATION}>
      <form
        className="fd-project-settings-form"
        noValidate
        aria-busy={form.saving}
        onSubmit={(event) => void form.submit(event)}
      >
        <Switches id={id} project={project} form={form} inputs={inputs} />
        <MilestoneField
          id={id}
          project={project}
          form={form}
          select={inputs.milestone}
        />
        <JobFields id={id} project={project} form={form} inputs={inputs} />
        <AutomationActions form={form} />
      </form>
    </Panel>
  );
}
