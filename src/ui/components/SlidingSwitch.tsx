import {
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type Ref,
  useEffect,
  useRef,
} from 'react';
import './controls.css';

export type SwitchTone = 'accent' | 'neutral';

export interface SlidingSwitchProps {
  label: string;
  count: number;
  index: number;
  tone: SwitchTone;
  as?: 'div' | 'nav';
  role?: 'group' | 'tablist';
  listRef?: Ref<HTMLDivElement> | undefined;
  children: ReactNode;
}

export const SWITCH_OPTION = 'fd-control fd-switch-option';

export function scrollIntoBox(box: HTMLElement, item: HTMLElement): void {
  const outer = box.getBoundingClientRect();
  const inner = item.getBoundingClientRect();
  if (inner.left < outer.left) {
    box.scrollLeft -= outer.left - inner.left;
  } else if (inner.right > outer.right) {
    box.scrollLeft += inner.right - outer.right;
  }
}

export function SlidingSwitch({
  label,
  count,
  index,
  tone,
  as = 'div',
  role,
  listRef,
  children,
}: SlidingSwitchProps): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const options = box.current?.querySelector('.fd-switch-options');
    const chosen = options?.children[index];
    if (box.current !== null && chosen instanceof HTMLElement) {
      scrollIntoBox(box.current, chosen);
    }
  }, [index]);
  const track: CSSProperties = {
    ['--fd-switch-count' as string]: count,
    ['--fd-switch-index' as string]: Math.max(index, 0),
  };
  const list =
    as === 'nav' ? (
      <nav className="fd-switch-options" aria-label={label}>
        {children}
      </nav>
    ) : (
      <div
        ref={listRef}
        className="fd-switch-options"
        role={role ?? 'group'}
        aria-label={label}
      >
        {children}
      </div>
    );
  return (
    <div ref={box} className="fd-switch" data-tone={tone}>
      <div className="fd-switch-track" style={track}>
        <span
          className="fd-switch-thumb"
          aria-hidden="true"
          data-shown={index >= 0}
        />
        {list}
      </div>
    </div>
  );
}
