import { describe, expect, it, vi } from 'vitest';
import { checkLinearKey, fetchLinear } from '../trackers/linear.ts';
import { DEMO_LINEAR, DEMO_LINEAR_KEY, fakeLinear } from './fake-linear.ts';
import { withFakeLinear } from './fake-linear-fetch.ts';

describe('withFakeLinear', () => {
  it('answers the Linear address from the fake and leaves every other address alone', async () => {
    const realFetch = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response('elsewhere')),
    );
    const faked = withFakeLinear(realFetch, fakeLinear(DEMO_LINEAR));
    vi.stubGlobal('fetch', faked);
    try {
      const transport = fetchLinear();
      expect(await checkLinearKey(transport, DEMO_LINEAR_KEY, 'OPS')).toEqual({
        status: 'ok',
        urlKey: 'example',
      });
      expect(await checkLinearKey(transport, 'lin_other', 'OPS')).toMatchObject(
        { error: 'BAD_TOKEN' },
      );
      expect(realFetch).not.toHaveBeenCalled();
      expect(await (await faked('http://127.0.0.1:1/health')).text()).toBe(
        'elsewhere',
      );
      expect(realFetch).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
