import type { ReactElement } from 'react';
import { figureParts } from './figure-text.ts';

export const FIGURE_CLASS = 'fd-figure';

export function FigureText({ text }: { text: string }): ReactElement {
  return (
    <>
      {figureParts(text).map((part, index) =>
        part.figure ? (
          <span key={index} className={FIGURE_CLASS}>
            {part.text}
          </span>
        ) : (
          part.text
        ),
      )}
    </>
  );
}
