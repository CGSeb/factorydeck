import { type ReactElement, useId } from 'react';
import { CliInstallGuide } from './CliInstallGuide.tsx';
import { CONNECT_ANOTHER } from './cli-connections-view.ts';
import { type FoldToggle, useFoldToggle } from './components/fold-toggle.ts';
import { Icon } from './components/Icon.tsx';
import type { WriteClipboard } from './frictions-api.ts';
import './components/controls.css';
import './cli-connections.css';

export type CliGuide = FoldToggle;

export function useCliGuide(empty: boolean): CliGuide {
  return useFoldToggle(empty);
}

export interface CliGuideFoldProps {
  guide: CliGuide;
  empty: boolean;
  origin: string;
  copy: WriteClipboard;
}

export function CliGuideFold({
  guide,
  empty,
  origin,
  copy,
}: CliGuideFoldProps): ReactElement {
  const id = useId();
  const closing = guide.phase === 'closing';
  return (
    <>
      {!empty && (
        <button
          type="button"
          className="fd-control fd-cli-guide-button fd-cli-another"
          aria-expanded={guide.open}
          aria-controls={guide.open ? id : undefined}
          onClick={guide.toggle}
        >
          <Icon name="chevron" size={14} className="fd-cli-another-chevron" />
          {CONNECT_ANOTHER}
        </button>
      )}
      {(guide.open || closing) && (
        <div
          className="fd-cli-guide-fold"
          data-fold={guide.phase === 'still' ? undefined : guide.phase}
          aria-hidden={closing || undefined}
          inert={closing}
        >
          <div className="fd-cli-guide-fold-inner">
            <CliInstallGuide id={id} origin={origin} copy={copy} />
          </div>
        </div>
      )}
    </>
  );
}
