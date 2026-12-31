import { getYieldDeploymentsForChain } from '@/config/yield';
import type { PoolSession, YieldDeployment } from '@/services/sdk-types';
import { displayTokenSymbol } from '@/services/share-display';

/**
 * The SDK yield namespace that serves `deployment`. With v2-monorepo #397 the
 * session answers `yieldFor(share)`; before it, `session.yield` is the chain's
 * FIRST deployment and nothing says which. Using it for a second share (USDC
 * typed, ppUSDT namespace) would wrap the wrong asset, so on an older SDK the
 * yield path is only taken when the chain has exactly one verified deployment,
 * or the namespace names the share itself.
 */
export function resolveYieldNamespace(
  session: PoolSession,
  deployment: YieldDeployment,
  chainId: number,
): NonNullable<PoolSession['yield']> {
  const share = deployment.ppUSDC.toLowerCase();
  const byToken = session.yieldFor?.(deployment.ppUSDC);
  if (byToken) return byToken;
  const first = session.yield;
  if (!first) throw new Error('Yield deployment is configured but the session has no yield module.');
  const firstShare = first.deployment?.ppUSDC?.toLowerCase();
  if (firstShare === share) return first;
  if (firstShare === undefined && getYieldDeploymentsForChain(chainId).length === 1) return first;
  throw new Error(`This build cannot deposit ${displayTokenSymbol(deployment.underlyingSymbol)} into its yield pool yet: the SDK serves one yield asset per chain. Nothing was sent.`);
}
