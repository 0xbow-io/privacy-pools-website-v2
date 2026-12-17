/**
 * The sentence that asks the user to choose a fallback address, and the field
 * that would let them, must appear on the same surfaces.
 *
 * The inline hub rendered the copy while suppressing the input, so the one
 * control the paragraph is about did not exist where it was read (Mike,
 * 2026-09-23: "There is no field to set fallback option btw"). A cross-chain
 * reshield now shows the field everywhere, and one boolean gates both.
 *
 * Source-level because the condition is the thing being fixed: a render test
 * would have to reproduce the hub, and the two conditions agreeing is what
 * went wrong, not what either one renders.
 */
import { describe, expect, test } from 'bun:test';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');
const source = readFileSync(join(ROOT, 'components/swap-modal-provider.tsx'), 'utf8');

describe('the fallback copy and its field are gated together', () => {
  test('changing recipient leaves the same fallback input and caption on screen', () => {
    const start = source.indexOf('{crossChainReshield && (', source.indexOf('swap-send-unregistered-learn-more'));
    const field = source.slice(start, source.indexOf('{crossChain && (', start));
    expect(field).toContain('value={sendFallback}');
    expect(field).toContain('Fallback address on {destinationName}');
    expect(field).toContain('Any leftover tokens go here publicly.');
    expect(field).not.toContain('crossChainSendField');
  });
});
