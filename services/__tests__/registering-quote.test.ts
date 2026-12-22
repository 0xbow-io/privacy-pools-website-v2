import { beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AddressSchema, RelayerInteractor } from '@privacy-pools-v2/sdk';

import { FetchHTTPClient } from '@/services/egress-http-client';
import * as policy from '@/services/egress-policy';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');
const RELAYER = 'https://relayer.example';
const ADDRESS = '0x1234567890abcdef1234567890abcdef12345678';

beforeAll(() => policy.setEgressMode('enforce'));

// v2-monorepo#538: the Citrea relayer refuses a registerAndRelay whose quote did
// not say `registering: true`. The SDK's schema drops keys it does not know, so
// a build without the field loses the flag silently.
describe('a quote for a relay that also registers', () => {
  async function sentBody(extra: { registering?: boolean }) {
    const bodies: Record<string, unknown>[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return Response.json({});
    }) as typeof fetch;
    try {
      const endpoint = { name: 'test', url: RELAYER, chainId: 4114, chainType: 'evm', status: 'active', address: ADDRESS, processorAddress: ADDRESS };
      const interactor = new RelayerInteractor({ relayers: [endpoint], httpClient: new FetchHTTPClient('relayer', RELAYER), addressSchema: AddressSchema } as never);
      // The empty answer fails parsing, after the real request reached fetch.
      await interactor.getWithdrawalQuote(endpoint as never, { asset: ADDRESS, commit: true, recipient: ADDRESS, extraGas: false, amount: '1', ...extra } as never).catch(() => undefined);
    } finally {
      globalThis.fetch = original;
    }
    expect(bodies).toHaveLength(1);
    return bodies[0]!;
  }

  test('carries the flag through the SDK and the egress policy', async () => {
    expect((await sentBody({ registering: true })).registering).toBe(true);
  });

  test('leaves the field out of an ordinary withdrawal', async () => {
    expect(Object.keys(await sentBody({}))).not.toContain('registering');
  });

  test('every getQuote in a flow that can register says whether it does', () => {
    const calls = (file: string) => {
      const source = readFileSync(join(ROOT, file), 'utf8');
      // The whole argument list, up to the parenthesis that closes the call.
      return [...source.matchAll(/\bgetQuote\(/g)].map((m) => {
        const start = m.index + m[0].length;
        let depth = 1;
        let end = start;
        while (depth > 0) {
          const c = source[end++];
          if (c === '(') depth++;
          else if (c === ')') depth--;
        }
        return source.slice(start, end - 1);
      });
    };
    const gasless = calls('hooks/use-gasless-registration.ts');
    expect(gasless).toHaveLength(3);
    for (const args of gasless) expect(args).toMatch(/registering|plan\.mode === 'register'/);
    const claim = calls('hooks/use-note-import.ts');
    expect(claim).toHaveLength(1);
    expect(claim[0]).toContain("relayed.mode === 'register-and-withdraw'");
    // Withdraw: both Review quotes and the cold-start Confirm quote. The fourth
    // is the share redemption, which never registers.
    const withdraw = calls('components/withdraw-modal-provider.tsx');
    expect(withdraw).toHaveLength(4);
    expect(withdraw.filter((args) => /\n\s+(registering|true),\n/.test(args))).toHaveLength(3);
  });
});
