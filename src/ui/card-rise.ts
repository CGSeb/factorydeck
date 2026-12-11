import { useEffect, useState } from 'react';
import { prefersReducedMotion } from './design/motion.ts';

let painted = false;

export function useCardRise(): { 'data-rise'?: '' } {
  const [rise] = useState(() => !painted && !prefersReducedMotion());
  useEffect(() => {
    painted = true;
  }, []);
  return rise ? { 'data-rise': '' } : {};
}
