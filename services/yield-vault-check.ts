import { createPublicClient, fallback } from 'viem';
import { getChainConfig } from '@/config/chains';
import { ACTIVE_DEPLOYMENTS_BY_CHAIN } from '@/config/environments';
import { getConfiguredYieldDeployments } from '@/config/yield';
import { policedHttp } from '@/services/egress-transport';
import { probeYieldVault, yieldVaultUsable, type ProbeableYieldDeployment, type VaultProbeState } from '@/services/yield-vault-probe';

/** Reads one configured vault on chain and records the verdict (services/yield-vault-probe.ts has the rule). */
export async function checkYieldVault(
  chainId: number,
  deployment: ProbeableYieldDeployment,
): Promise<Exclude<VaultProbeState, 'unverified'>> {
  const chainCfg = getChainConfig(chainId);
  const rpcUrls = (chainCfg?.rpcUrls ?? (chainCfg?.rpcUrl ? [chainCfg.rpcUrl] : [])).filter(Boolean);
  // Bounded on purpose (kimi review of 7483ea3): with viem's defaults a hung
  // endpoint costs 10s, a TimeoutError carries no numeric code so the WHOLE
  // fallback walk is retried 3 more times, and Sepolia lists 4 URLs, which is
  // ~160s added to session init in the worst case. 5s per URL, no retries:
  // ~20s worst case, and 'unreachable' is the (closed) answer either way.
  const probeClient = rpcUrls.length > 0
    ? createPublicClient({
      transport: fallback(rpcUrls.map((url) => policedHttp(url, { timeout: 5_000 })), { retryCount: 0 }),
    })
    : null;
  const expectedPool = ACTIVE_DEPLOYMENTS_BY_CHAIN[chainId];
  return probeYieldVault(
    chainId,
    deployment,
    async (address) => (probeClient ? probeClient.getCode({ address: address as `0x${string}` }) : undefined),
    // Structural check: the router must wrap this share and deposit into
    // this chain's Entrypoint + PoolVault. Without a client or a known pool
    // there is nothing to compare against, and the probe reads unreachable.
    probeClient && expectedPool
      ? {
          expected: { entrypoint: expectedPool.entrypoint, poolVault: expectedPool.pool },
          readRouter: async (router) => {
            const [vault, entrypoint, poolVault] = await Promise.all((['VAULT', 'ENTRYPOINT', 'POOL_VAULT'] as const).map((fn) =>
              probeClient.readContract({
                address: router as `0x${string}`,
                abi: [{ type: 'function', name: fn, stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] }] as const,
                functionName: fn,
              }) as Promise<string>));
            // NATIVE_MODE is read on its own and tolerated when it reverts: a
            // router deployed before that getter existed is an ERC-20 router,
            // and routerMatches reads an absent value as exactly that. A
            // native-mode deployment needs `true` here, so an unreadable
            // answer fails that config closed while leaving ppUSDC alone.
            const nativeMode = await probeClient.readContract({
              address: router as `0x${string}`,
              abi: [{ type: 'function', name: 'NATIVE_MODE', stateMutability: 'view', inputs: [], outputs: [{ type: 'bool' }] }] as const,
              functionName: 'NATIVE_MODE',
            }).then((v) => v as boolean).catch(() => undefined);
            return { vault, entrypoint, poolVault, nativeMode };
          },
        }
      : undefined,
  );
}

/**
 * The background grid's check of every vault this build configures on a chain.
 *
 * A session used to be the only thing that verified a vault, so a visitor who
 * had not signed in had none: shielding for someone else then either asked for
 * the sign-in or checked the vault as Shield was pressed. Here every client
 * asks the same questions at page load, whatever it then does. A verified vault
 * is not read again, and a failed read never takes a verdict back. Throws when a
 * vault could not be reached, so the grid tries again.
 */
export async function refreshYieldVaultChecks(chainId: number): Promise<number> {
  const open = getConfiguredYieldDeployments(chainId).filter((d) => !yieldVaultUsable(chainId, d.ppUSDC));
  const verdicts = await Promise.all(open.map((d) => checkYieldVault(chainId, d)));
  if (verdicts.includes('unreachable')) throw new Error(`yield vaults on chain ${chainId} could not be read`);
  return verdicts.length;
}
