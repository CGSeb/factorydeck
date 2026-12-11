import {
  type ReactElement,
  type Ref,
  type RefObject,
  useId,
  useRef,
} from 'react';
import { Panel } from './components/Panel.tsx';
import { Select } from './components/Select.tsx';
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
  PRIORITY_HINT,
  PRIORITY_LABEL,
  SAVE_AUTOMATION,
  useAutomationForm,
} from './automation-form.ts';
import {
  jobsHint,
  milestoneOptions,
  showsNoRunner,
} from './automation-options.ts';
import {
  CheckField,
  FieldText,
  TextField,
  described,
} from './automation-fields.tsx';
import { ModelFields } from './AutomationModel.tsx';
import { useReportChanged } from './leave-guard.ts';
import { SAVED, SAVING } from './project-settings-form.ts';
import type { SaveAutomation } from './automation-api.ts';
import type { ListedProject } from './projects-api.ts';
import { ButtonLabel } from './components/ButtonLabel.tsx';
import { Answer } from './components/Answer.tsx';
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
  select: Ref<HTMLButtonElement>;
}): ReactElement {
  const fieldId = `${id}-milestone`;
  const error = form.errors.milestone;
  return (
    <div className="fd-setup-field">
      <label htmlFor={fieldId}>{MILESTONE_LABEL}</label>
      <Select
        triggerRef={select}
        id={fieldId}
        size="field"
        value={form.values.milestone}
        options={milestoneOptions(
          project.automation.milestone,
          project.milestones,
          form.values.milestone,
        )}
        invalid={error !== undefined}
        describedBy={described(fieldId, error, true)['aria-describedby']}
        onChange={(milestone) => {
          form.change('milestone', milestone);
        }}
      />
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
          <ButtonLabel
            label={SAVE_AUTOMATION}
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
      <Answer
        className="fd-setup-error fd-project-settings-missing"
        text={form.errors.form}
      />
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
  milestone: RefObject<HTMLButtonElement | null>;
  maxRunning: RefObject<HTMLInputElement | null>;
  runnerLabels: RefObject<HTMLInputElement | null>;
  priorityLabels: RefObject<HTMLInputElement | null>;
  model: RefObject<HTMLButtonElement | null>;
  modelName: RefObject<HTMLInputElement | null>;
  effort: RefObject<HTMLButtonElement | null>;
}

function useInputs(): Refs {
  return {
    autoBuild: useRef<HTMLInputElement | null>(null),
    autoFix: useRef<HTMLInputElement | null>(null),
    milestone: useRef<HTMLButtonElement | null>(null),
    maxRunning: useRef<HTMLInputElement | null>(null),
    runnerLabels: useRef<HTMLInputElement | null>(null),
    priorityLabels: useRef<HTMLInputElement | null>(null),
    model: useRef<HTMLButtonElement | null>(null),
    modelName: useRef<HTMLInputElement | null>(null),
    effort: useRef<HTMLButtonElement | null>(null),
  };
}

function ModelSection({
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
    <ModelFields
      id={id}
      agent={project.automation.agent}
      model={form.values.model}
      modelName={form.values.modelName}
      effort={form.values.effort}
      errors={form.errors}
      inputs={inputs}
      onModel={form.changeModel}
      onModelName={(name) => {
        form.change('modelName', name);
      }}
      onEffort={(effort) => {
        form.change('effort', effort);
      }}
    />
  );
}

export function AutomationSection({
  project,
  saveAutomation,
  onSaved,
  onChanged,
}: AutomationSectionProps): ReactElement {
  const id = useId();
  const inputs = useInputs();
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
        <TextField
          id={`${id}-priorityLabels`}
          name="priorityLabels"
          label={PRIORITY_LABEL}
          hint={PRIORITY_HINT}
          value={form.values.priorityLabels}
          error={form.errors.priorityLabels}
          numeric={false}
          input={inputs.priorityLabels}
          onChange={(value) => {
            form.change('priorityLabels', value);
          }}
        />
        <JobFields id={id} project={project} form={form} inputs={inputs} />
        <ModelSection id={id} project={project} form={form} inputs={inputs} />
        <AutomationActions form={form} />
      </form>
    </Panel>
  );
}
