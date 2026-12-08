import {
  type ReactElement,
  type Ref,
  type RefObject,
  useEffect,
  useRef,
} from 'react';
import { Select, type SelectOption } from './components/Select.tsx';
import { TextField, described } from './automation-fields.tsx';
import {
  EFFORT_LABEL,
  MODEL_LABEL,
  MODEL_NAME_HINT,
  MODEL_NAME_LABEL,
  OTHER_MODEL,
  effortOptions,
  modelOptions,
} from './model-choice.ts';

export interface ModelFieldsProps {
  id: string;
  agent: string;
  model: string;
  modelName: string;
  effort: string;
  errors: { model?: string; modelName?: string; effort?: string };
  inputs: {
    model: Ref<HTMLButtonElement>;
    modelName: RefObject<HTMLInputElement | null>;
    effort: Ref<HTMLButtonElement>;
  };
  onModel: (model: string) => void;
  onModelName: (name: string) => void;
  onEffort: (effort: string) => void;
}

function SelectField({
  id,
  label,
  value,
  options,
  error,
  select,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: readonly SelectOption<string>[];
  error: string | undefined;
  select: Ref<HTMLButtonElement>;
  onChange: (value: string) => void;
}): ReactElement {
  return (
    <div className="fd-setup-field">
      <label htmlFor={id}>{label}</label>
      <Select
        triggerRef={select}
        id={id}
        size="field"
        value={value}
        options={options}
        invalid={error !== undefined}
        describedBy={described(id, error, false)['aria-describedby']}
        onChange={onChange}
      />
      <p id={`${id}-error`} className="fd-setup-error" role="alert">
        {error}
      </p>
    </div>
  );
}

function useFocusName(
  model: string,
  name: RefObject<HTMLInputElement | null>,
): (model: string) => void {
  const wanted = useRef(false);
  useEffect(() => {
    if (wanted.current && model === OTHER_MODEL) name.current?.focus();
    wanted.current = false;
  }, [model, name]);
  return (next) => {
    wanted.current = next === OTHER_MODEL;
  };
}

export function ModelFields(props: ModelFieldsProps): ReactElement {
  const { id, model, errors, inputs } = props;
  const chose = useFocusName(model, inputs.modelName);
  return (
    <>
      <SelectField
        id={`${id}-model`}
        label={MODEL_LABEL}
        value={model}
        options={modelOptions(props.agent)}
        error={errors.model}
        select={inputs.model}
        onChange={(next) => {
          chose(next);
          props.onModel(next);
        }}
      />
      {model === OTHER_MODEL && (
        <TextField
          id={`${id}-modelName`}
          name="modelName"
          label={MODEL_NAME_LABEL}
          hint={MODEL_NAME_HINT}
          value={props.modelName}
          error={errors.modelName}
          numeric={false}
          input={inputs.modelName}
          onChange={props.onModelName}
        />
      )}
      <SelectField
        id={`${id}-effort`}
        label={EFFORT_LABEL}
        value={props.effort}
        options={effortOptions}
        error={errors.effort}
        select={inputs.effort}
        onChange={props.onEffort}
      />
    </>
  );
}
