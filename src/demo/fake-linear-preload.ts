import { DEMO_LINEAR, fakeLinear } from './fake-linear.ts';
import { withFakeLinear } from './fake-linear-fetch.ts';

globalThis.fetch = withFakeLinear(globalThis.fetch, fakeLinear(DEMO_LINEAR));
