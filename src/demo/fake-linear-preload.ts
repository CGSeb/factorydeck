import { fakeLinear } from './fake-linear.ts';
import { demoLinear } from './linear-demo.ts';
import {
  FAKE_LINEAR_FILE,
  fakeLinearFile,
  withFakeLinear,
} from './fake-linear-fetch.ts';

const file = process.env[FAKE_LINEAR_FILE];

globalThis.fetch = withFakeLinear(
  globalThis.fetch,
  file === undefined || file === ''
    ? fakeLinear(demoLinear(new Date()))
    : fakeLinearFile(file),
);
