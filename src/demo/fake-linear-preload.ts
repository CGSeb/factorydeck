import { DEMO_LINEAR, fakeLinear } from './fake-linear.ts';
import { fakeLinearFile, withFakeLinear } from './fake-linear-fetch.ts';

export const FAKE_LINEAR_FILE = 'FACTORYDECK_FAKE_LINEAR';

const file = process.env[FAKE_LINEAR_FILE];

globalThis.fetch = withFakeLinear(
  globalThis.fetch,
  file === undefined || file === ''
    ? fakeLinear(DEMO_LINEAR)
    : fakeLinearFile(file),
);
