// How many blocks of v1 history to ask an endpoint for at once. Pure.
import { DEFAULT_MAX_BLOCK_RANGE, windowForCustomEndpoint } from '@/services/rpc-log-chunking';

/**
 * Two million blocks of the mainnet pools are more than one answer may hold, and
 * that refusal drops the sweep to 10,000 blocks a call. Half a million fit with
 * room to spare (the busiest had about 4,000 events in December 2026).
 */
const DENSE_WINDOW = 500_000n;
/**
 * The other chains have fast blocks and few events: Arbitrum's 132 million held
 * 1,137 in December 2026, and Alchemy gave them in one answer.
 */
const SPARSE_WINDOW = 50_000_000n;
/** What arb1.arbitrum.io says it allows. */
const ARB1_WINDOW = 10_000_000n;

/** `preset` is the chain's configured window, which was measured on the first endpoint only. */
export function v1LogWindow(chainId: number, url: string, preset: bigint | undefined, first: boolean): bigint | undefined {
  if (/^https:\/\/arb1\.arbitrum\.io\//.test(url)) return ARB1_WINDOW;
  if (!first) return windowForCustomEndpoint(preset);
  // Only a provider that takes wide ranges has a preset above the default.
  if (preset === undefined || preset <= DEFAULT_MAX_BLOCK_RANGE) return preset;
  return chainId === 1 ? (preset > DENSE_WINDOW ? DENSE_WINDOW : preset) : preset < 1_000_000n ? preset : SPARSE_WINDOW;
}

/**
 * A chain's whole history is at most a few calls where it can be read at all. An
 * endpoint that would need more than this many cannot serve it.
 */
const MOST_CALLS = 500;

/** Throws once one read has cost an endpoint too much, before the first call when that is already plain. */
export function v1LogBudget(from: bigint, to: bigint, window: bigint): () => void {
  const refuse = () => { throw new Error('This endpoint gives too little v1 history at a time'); };
  if ((to - from) / window >= BigInt(MOST_CALLS)) refuse();
  let calls = 0;
  return () => { if (++calls > MOST_CALLS) refuse(); };
}
