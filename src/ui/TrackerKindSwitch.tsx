import type { ReactElement, RefObject } from 'react';
import type { TrackerKind } from '../trackers/connection-types.ts';
import { SWITCH_OPTION, SlidingSwitch } from './components/SlidingSwitch.tsx';
import { NewTabLink } from './TokenLink.tsx';
import { KIND, KIND_OPTIONS, keyHelp } from './trackers-view.ts';
import './components/layout.css';
import './projects.css';

export interface TrackerKindSwitchProps {
  kind: TrackerKind;
  disabled: boolean;
  first: RefObject<HTMLElement | null>;
  onChange: (kind: TrackerKind) => void;
}

export function TrackerKindSwitch({
  kind,
  disabled,
  first,
  onChange,
}: TrackerKindSwitchProps): ReactElement {
  return (
    <div className="fd-tracker-kind-switch">
      <SlidingSwitch
        label={KIND}
        count={KIND_OPTIONS.length}
        index={KIND_OPTIONS.findIndex(({ value }) => value === kind)}
        tone="accent"
      >
        {KIND_OPTIONS.map((option) => (
          <button
            key={option.value}
            ref={
              option.value === kind
                ? (element) => {
                    first.current = element;
                  }
                : undefined
            }
            type="button"
            className={SWITCH_OPTION}
            aria-pressed={option.value === kind}
            disabled={disabled}
            onClick={() => {
              if (option.value !== kind) onChange(option.value);
            }}
          >
            {option.label}
          </button>
        ))}
      </SlidingSwitch>
    </div>
  );
}

export function TrackerKindHeading({
  ids,
  title,
  faded,
  ...props
}: TrackerKindSwitchProps & {
  ids: { title: string; text: string };
  title: string;
  faded: boolean;
}): ReactElement {
  return (
    <>
      <h2 id={ids.title} className="fd-dialog-title">
        {title}
      </h2>
      <TrackerKindSwitch {...props} />
      <p
        key={faded ? props.kind : 'help'}
        id={ids.text}
        className={faded ? 'fd-dialog-text fd-fade' : 'fd-dialog-text'}
      >
        <KeyHelpLine kind={props.kind} />
      </p>
    </>
  );
}

export function KeyHelpLine({ kind }: { kind: TrackerKind }): ReactElement {
  const { link, href, rest } = keyHelp(kind);
  return (
    <>
      <NewTabLink href={href}>{link}</NewTabLink>
      {rest}
    </>
  );
}
