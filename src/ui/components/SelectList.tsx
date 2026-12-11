import {
  type CSSProperties,
  type ReactElement,
  type RefObject,
  useEffect,
} from 'react';
import { useLeaveSoftly } from './leave-softly.ts';
import type { ListSide } from './select-placement.ts';
import type { SelectOption, SelectState } from './select-state.ts';

function Check(): ReactElement {
  return (
    <svg
      className="fd-select-check"
      width="14"
      height="14"
      viewBox="0 0 14 14"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M3 7.5 5.8 10 11 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SelectItem<T extends string>({
  id,
  index,
  option,
  active,
  selected,
  onActive,
  onChoose,
}: {
  id: string;
  index: number;
  option: SelectOption<T>;
  active: boolean;
  selected: boolean;
  onActive: (index: number) => void;
  onChoose: (index: number) => void;
}): ReactElement {
  return (
    <li
      id={id}
      role="option"
      data-index={index}
      data-value={option.value}
      data-active={active}
      aria-selected={selected}
      aria-disabled={option.disabled === true ? true : undefined}
      className="fd-select-option"
      onPointerDown={(event) => {
        event.preventDefault();
      }}
      onPointerMove={() => {
        if (!active) onActive(index);
      }}
      onClick={() => {
        onChoose(index);
      }}
    >
      <span className="fd-select-option-label">{option.label}</span>
      <Check />
    </li>
  );
}

export function SelectList<T extends string>({
  select,
  labelProps,
  options,
  style,
  side,
  listRef,
}: {
  select: SelectState;
  style: CSSProperties;
  side?: ListSide | undefined;
  listRef: RefObject<HTMLUListElement | null>;
  labelProps: { 'aria-label'?: string; 'aria-labelledby'?: string };
  options: readonly SelectOption<T>[];
}): ReactElement {
  const { listId: id, optionId, active, selectedIndex } = select;
  const onActive = select.setActive;
  const onChoose = select.choose;
  useLeaveSoftly(listRef, 'menu');
  useEffect(() => {
    const element = listRef.current?.querySelector<HTMLElement>(
      `[data-index="${String(active)}"]`,
    );
    element?.scrollIntoView?.({ block: 'nearest' });
  }, [active, listRef]);
  return (
    <ul
      ref={listRef}
      id={id}
      role="listbox"
      {...labelProps}
      className="fd-select-list"
      data-side={side}
      style={style}
      tabIndex={-1}
    >
      {options.map((option, index) => (
        <SelectItem
          key={option.value}
          id={optionId(index)}
          index={index}
          option={option}
          active={index === active}
          selected={index === selectedIndex}
          onActive={onActive}
          onChoose={onChoose}
        />
      ))}
    </ul>
  );
}

export function listLabel(
  ariaLabel: string | undefined,
  labelId: string,
): { 'aria-label'?: string; 'aria-labelledby'?: string } {
  return ariaLabel === undefined
    ? { 'aria-labelledby': labelId }
    : { 'aria-label': ariaLabel };
}
