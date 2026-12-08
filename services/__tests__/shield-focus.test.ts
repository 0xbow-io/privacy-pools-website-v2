import { afterEach, expect, test } from 'bun:test';

import { onShieldFocusRequest, requestShieldFocus, resetShieldFocusForTests } from '@/services/shield-focus';

afterEach(() => resetShieldFocusForTests());

test('a mounted widget takes the request at once', () => {
  let calls = 0;
  const stop = onShieldFocusRequest(() => { calls += 1; });
  expect(requestShieldFocus()).toBe(true);
  expect(calls).toBe(1);
  stop();
});

test('a request with no widget waits for the next one to mount, once', () => {
  expect(requestShieldFocus()).toBe(false);
  let calls = 0;
  const stop = onShieldFocusRequest(() => { calls += 1; });
  expect(calls).toBe(1);
  const other = onShieldFocusRequest(() => { calls += 1; });
  expect(calls).toBe(1);
  stop(); other();
});
