import {
  type ReactElement,
  type Ref,
  type RefObject,
  useEffect,
  useId,
  useRef,
} from 'react';
import { listLabel, SelectList } from './SelectList.tsx';
import { useListPlacement } from './select-placement.ts';
import {
  type SelectOption,
  type SelectState,
  useSelect,
} from './select-state.ts';
import './controls.css';

export type { SelectOption } from './select-state.ts';

export type SelectAlign = 'start' | 'end';
export type SelectSize = 'default' | 'field' | 'cell';

export interface SelectProps<T extends string> {
  options: readonly SelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
  id?: string;
  ariaLabel?: string;
  labelId?: string;
  title?: string;
  className?: string;
  align?: SelectAlign;
  size?: SelectSize;
  disabled?: boolean | undefined;
  invalid?: boolean | undefined;
  describedBy?: string | undefined;
  triggerRef?: Ref<HTMLButtonElement>;
  dataControl?: string;
  defaultOpen?: boolean | undefined;
  onClose?: (() => void) | undefined;
}

function useOpenLifecycle(
  open: boolean,
  defaultOpen: boolean,
  onClose: (() => void) | undefined,
): RefObject<HTMLButtonElement | null> {
  const trigger = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (defaultOpen) trigger.current?.focus();
  }, [trigger, defaultOpen]);
  useEffect(() => {
    if (wasOpen.current && !open) onClose?.();
    wasOpen.current = open;
  }, [open, onClose]);
  return trigger;
}

function Chevron(): ReactElement {
  return (
    <svg
      className="fd-select-chevron"
      width="12"
      height="12"
      viewBox="0 0 12 12"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M2.5 4.5 6 8l3.5-3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SelectTrigger({
  select,
  triggerRef,
  id,
  className,
  ariaLabel,
  title,
  value,
  label,
  disabled,
  invalid,
  describedBy,
  dataControl,
}: {
  select: SelectState;
  triggerRef: (element: HTMLButtonElement | null) => void;
  id: string;
  className: string;
  ariaLabel: string | undefined;
  title: string | undefined;
  value: string;
  label: string | undefined;
  disabled: boolean;
  invalid: boolean | undefined;
  describedBy: string | undefined;
  dataControl: string | undefined;
}): ReactElement {
  const { open, listId, optionId, active } = select;
  return (
    <button
      ref={triggerRef}
      id={id}
      type="button"
      role="combobox"
      className={className}
      aria-label={ariaLabel}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? listId : undefined}
      aria-activedescendant={open ? optionId(active) : undefined}
      aria-invalid={invalid}
      aria-describedby={describedBy}
      data-control={dataControl}
      disabled={disabled}
      data-value={value}
      title={title}
      onClick={select.toggle}
      onKeyDown={select.onKeyDown}
      onBlur={select.close}
    >
      <span className="fd-select-value">{label}</span>
      <Chevron />
    </button>
  );
}

function useSharedRef(
  own: RefObject<HTMLButtonElement | null>,
  other: Ref<HTMLButtonElement> | undefined,
): (element: HTMLButtonElement | null) => void {
  return (element) => {
    own.current = element;
    if (typeof other === 'function') other(element);
    else if (other) other.current = element;
  };
}

/**
 * A select-only combobox (WAI-ARIA APG pattern): focus stays on the trigger
 * and the active option is announced through `aria-activedescendant`.
 */
export function Select<T extends string>({
  options,
  value,
  onChange,
  id,
  ariaLabel,
  labelId,
  title,
  className = 'fd-control fd-select-trigger',
  align = 'start',
  size = 'default',
  disabled = false,
  invalid,
  describedBy,
  triggerRef,
  dataControl,
  defaultOpen = false,
  onClose,
}: SelectProps<T>): ReactElement {
  const ownId = useId();
  const triggerId = id ?? ownId;
  const select = useSelect(options, value, onChange, {
    initiallyOpen: defaultOpen,
    disabled,
  });
  const trigger = useOpenLifecycle(select.open, defaultOpen, onClose);
  const placed = useListPlacement(select.open, trigger, align);
  const setTrigger = useSharedRef(trigger, triggerRef);

  return (
    <div ref={select.rootRef} className="fd-select" data-size={size}>
      <SelectTrigger
        select={select}
        triggerRef={setTrigger}
        id={triggerId}
        className={className}
        ariaLabel={ariaLabel}
        title={title}
        value={value}
        label={options[select.selectedIndex]?.label}
        disabled={disabled}
        invalid={invalid}
        describedBy={describedBy}
        dataControl={dataControl}
      />
      {select.open ? (
        <SelectList
          select={select}
          style={placed.style}
          side={placed.side}
          listRef={placed.list}
          labelProps={listLabel(ariaLabel, labelId ?? triggerId)}
          options={options}
        />
      ) : null}
    </div>
  );
}
