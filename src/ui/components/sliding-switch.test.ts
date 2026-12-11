// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { scrollIntoBox } from './SlidingSwitch.tsx';

function boxAt(left: number, right: number): HTMLElement {
  const element = document.createElement('div');
  element.getBoundingClientRect = () =>
    DOMRect.fromRect({ x: left, width: right - left });
  return element;
}

describe('scrollIntoBox', () => {
  it('scrolls an option cut on the right into view', () => {
    const box = boxAt(0, 200);
    Object.defineProperty(box, 'scrollLeft', { value: 0, writable: true });
    scrollIntoBox(box, boxAt(180, 260));
    expect(box.scrollLeft).toBe(60);
  });

  it('scrolls an option cut on the left into view', () => {
    const box = boxAt(0, 200);
    Object.defineProperty(box, 'scrollLeft', { value: 100, writable: true });
    scrollIntoBox(box, boxAt(-40, 40));
    expect(box.scrollLeft).toBe(60);
  });

  it('leaves the box alone when the option is in view', () => {
    const box = boxAt(0, 200);
    Object.defineProperty(box, 'scrollLeft', { value: 30, writable: true });
    scrollIntoBox(box, boxAt(20, 120));
    expect(box.scrollLeft).toBe(30);
  });
});
