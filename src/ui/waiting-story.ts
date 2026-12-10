import { type ReactElement, createElement, useEffect, useState } from 'react';
import { userEvent, within } from 'storybook/test';
import type { FeatureBlocker } from '../features/types.ts';
import { waitingBlockers } from '../git-host/waiting.ts';
import type { BuildIssue } from './build-api.ts';
import { IssueCard } from './components/IssueCard.tsx';
import { waitingOn } from './components/waiting-on.ts';
import { renderRouterLink } from './Layout.tsx';
import { useBuilds } from './use-builds.ts';
import { WaitingBlockers } from './WaitingBlockers.tsx';

export const WAITING_PROJECT = '/home/dev/example-app';

export interface Reloads {
  next: () => void;
}

export function reloads(): Reloads {
  return { next: () => undefined };
}

function noReload(): void {
  return undefined;
}

export interface WaitingHarnessProps {
  steps: readonly (readonly FeatureBlocker[])[];
  buildIssue: BuildIssue;
  canQueue?: boolean;
  reloader?: Reloads;
}

export function WaitingHarness({
  steps,
  buildIssue,
  canQueue = true,
  reloader = reloads(),
}: WaitingHarnessProps): ReactElement {
  const [step, setStep] = useState(0);
  useEffect(() => {
    reloader.next = () => {
      setStep((previous) => Math.min(previous + 1, steps.length - 1));
    };
  }, [reloader, steps.length]);
  const blockers = steps[step] ?? [];
  const builds = useBuilds(
    canQueue ? buildIssue : undefined,
    blockers,
    noReload,
  );
  const waiting = waitingOn('ready', blockers);
  const list = createElement(WaitingBlockers, {
    project: WAITING_PROJECT,
    blockers: waitingBlockers('ready', blockers),
    period: '7d',
    builds,
  });
  return createElement(
    'div',
    { style: { maxWidth: 320 } },
    createElement(IssueCard, {
      issue: {
        project: WAITING_PROJECT,
        projectName: 'example-app',
        projectColor: 'var(--fd-accent)',
        reference: '90',
        title: { status: 'found', title: 'Export the board' },
        href: '/features/90',
      },
      ...(waiting === null
        ? {}
        : { badge: { kind: 'waiting', waiting, blockers: list } }),
      showProject: false,
      renderLink: renderRouterLink,
    }),
  );
}

export function badgeOf(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('button', {
    name: /^Waiting on issue/,
  });
}

export async function openPopover(
  canvasElement: HTMLElement,
): Promise<HTMLElement> {
  await userEvent.click(badgeOf(canvasElement));
  return within(canvasElement).findByRole('dialog');
}

export function linesOf(dialog: HTMLElement): HTMLElement[] {
  return within(dialog).getAllByRole('listitem');
}
