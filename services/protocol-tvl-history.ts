import { isStablecoin } from './token-format';
import type { EventSnapshotResponse } from './api-types';
import { buildPoolTvlHistory, TVL_HISTORY_START, tvlPointIndex, type TvlHistory } from './pool-tvl-history';
import { formatUnits } from 'viem';
import { interpolateAssetsPerShare, sharesToAssets, type ShareRateSeries } from './share-rate-history';
export const FEED_PROTOCOL_TVL = 'protocol-tvl-history';
export type HistoricalPriceComponent = { chainId: string; asset: string; price: string; priceDecimals: number; priceSource: string; decimals?: number; kind?: string; aggregator?: string; feedChainId?: string; assetsPerShareUnit?: string; underlyingDecimals?: number };


export type ProtocolTvlPage = {
  campaignKey: string; priceRule: string; sampleIntervalSeconds: number;
  includedPools: { chainId: string; poolConfigurationId: string }[];
  seriesHasMore: boolean; seriesNextSince: string | null;
  series: { at: string; totalUsd8: string; priced: boolean; components?: HistoricalPriceComponent[] }[];
};

/** Refuse incomplete coverage and unpriced samples instead of publishing a subtotal as protocol TVL. */
export function protocolTvlHistory(page: ProtocolTvlPage, requiredChains: readonly number[]): TvlHistory {
  const unavailable = (error: string): TvlHistory => ({ points: [], asOf: 0, error });
  const chains = new Set(page.includedPools?.map(pool => Number(pool.chainId)));
  if (!requiredChains.length || requiredChains.some(chain => !chains.has(chain)) || [...chains].some(chain => !requiredChains.includes(chain))) {
    return unavailable('Historical TVL is not yet available for every protocol network.');
  }
  if (page.seriesHasMore || page.priceRule !== 'chainlink-served-at-sample' || !Array.isArray(page.series) || !Number.isFinite(page.sampleIntervalSeconds) || page.sampleIntervalSeconds <= 0) {
    return unavailable('Protocol history is unavailable.');
  }
  try {
    const points = page.series.map(row => {
      if (!row.priced || !/^0x[0-9a-f]{64}$/i.test(row.at) || !/^0x[0-9a-f]{64}$/i.test(row.totalUsd8)) throw new Error('Unpriced or malformed sample');
      const time = Number(BigInt(row.at)) * 1000;
      const value = Number(formatUnits(BigInt(row.totalUsd8), 8));
      if (!Number.isFinite(time) || time <= 0 || !Number.isFinite(value)) throw new Error('Invalid sample');
      return { time, value };
    });
    for (let i = 1; i < points.length; i++) {
      if (points[i].time - points[i - 1].time !== page.sampleIntervalSeconds * 1000) throw new Error('Missing sample');
    }
    return { points, asOf: points.at(-1)?.time ?? 0 };
  } catch { return unavailable('Protocol history has missing or unpriced observations.'); }
}

/** Cursor pagination must keep one campaign/scope; never blend two changing responses. */
export async function loadProtocolTvlPages(read: (since?: string) => Promise<ProtocolTvlPage>): Promise<ProtocolTvlPage> {
  let result = await read();
  const identity = JSON.stringify([result.campaignKey, result.priceRule, result.sampleIntervalSeconds, result.includedPools]);
  const cursors = new Set<string>();
  for (let page = 1; result.seriesHasMore; page++) {
    const cursor = result.seriesNextSince;
    if (page >= 100 || !cursor || !Number.isFinite(Date.parse(cursor)) || cursors.has(cursor)) throw new Error('Incomplete protocol history');
    cursors.add(cursor);
    const next = await read(cursor);
    if (JSON.stringify([next.campaignKey, next.priceRule, next.sampleIntervalSeconds, next.includedPools]) !== identity) throw new Error('Protocol scope changed during pagination');
    result = { ...next, series: [...result.series, ...next.series] };
  }
  return result;
}

export type ProtocolAssetHistory = { chainId: number; address: string; currency: string; decimals: number; isShare: boolean; history: TvlHistory; rates?: ShareRateSeries };

/** Reconstruct ALL configured pools, sharing historical prices only for the same known underlying currency. */
export function aggregateProtocolTvl(page: ProtocolTvlPage, assets: ProtocolAssetHistory[], currencyOf: (chainId: number, address: string) => string | undefined): TvlHistory {
  const unavailable = (): TvlHistory => ({ points: [], asOf: 0, error: 'Complete protocol history is unavailable.' });
  if (!assets.length || !Number.isFinite(page.sampleIntervalSeconds) || page.sampleIntervalSeconds <= 0 || page.seriesHasMore || page.priceRule !== 'chainlink-served-at-sample' || !page.series.length || assets.some(a => a.history.error)) return unavailable();
  const points: { time: number; value: number }[] = [];
  try {
  for (const sample of page.series) {
    if (!/^0x[0-9a-f]{64}$/i.test(sample.at)) return unavailable();
    const time = Number(BigInt(sample.at)) * 1000;
    if (!sample.priced || !sample.components || !Number.isFinite(time)) return unavailable();
    let total = 0n, missing = false;
    for (const asset of assets) {
      if (asset.history.asOf < time) { missing = true; break; }
      const observations = asset.history.points;
      const raw = !observations.length || time < observations[0].time ? 0n : observations[tvlPointIndex(observations, time)].raw;
      if (raw === 0n) continue;
      if (raw === undefined) { missing = true; break; }
      const own = sample.components.find(c => Number(c.chainId) === asset.chainId && c.asset.toLowerCase() === asset.address.toLowerCase());
      const price = own ?? sample.components.find(c => currencyOf(Number(c.chainId), c.asset) === asset.currency)
        ?? (isStablecoin(asset.currency) ? { price: '100000000', priceDecimals: 8, priceSource: 'stablecoin-peg' } : undefined);
      if (!price || !['chainlink', 'stablecoin-peg'].includes(price.priceSource) || !/^\d+$/.test(price.price) || !Number.isInteger(price.priceDecimals) || price.priceDecimals < 0 || price.priceDecimals > 36) { missing = true; break; }
      let balance = raw, decimals = asset.decimals;
      if (asset.isShare) {
        const rates = asset.rates;
        const rate = own?.assetsPerShareUnit ? BigInt(own.assetsPerShareUnit) : rates ? interpolateAssetsPerShare([...rates.history, ...(rates.current ? [rates.current] : [])], { timestampSec: time / 1000 }) : null;
        const underlyingDecimals = own?.underlyingDecimals ?? rates?.ref.underlyingDecimals;
        if (rate === null || rate <= 0n || underlyingDecimals === undefined) { missing = true; break; }
        balance = sharesToAssets(raw, rate, asset.decimals); decimals = underlyingDecimals;
      }
      total += balance * BigInt(price.price) * 100000000n / 10n ** BigInt(decimals + price.priceDecimals);
    }
    // Missing initial conversion coverage may shorten history, but never bridge a later gap.
    if (missing) { if (points.length) break; continue; }
    if (points.length && time - points[points.length - 1].time !== page.sampleIntervalSeconds * 1000) return unavailable();
    points.push({ time, value: Number(formatUnits(total, 8)) });
  }
  return points.length ? { points, asOf: points[points.length - 1].time } : unavailable();
  } catch { return unavailable(); }
}


export type CurrentTvlAsset = {
  chainId: number; tokenAddress: string; tvlRaw?: string; tvlDecimals?: number;
  tvlUsd: number | null; tvlUnitPrice?: number | null;
};

/**
 * Indexed balance history valued at CURRENT prices, not historical USD quotes.
 * Reconcile every raw balance and the total before publishing. A different pool
 * era, technical-deposit exclusion, missing page or stale snapshot fails closed.
 * Current per-asset USD/raw ratios preserve the summary's share-price convention.
 */
export function currentPriceProtocolHistory(snapshots: EventSnapshotResponse[], assets: CurrentTvlAsset[], asOf: number, expectedUsd: number | null): TvlHistory {
  const unavailable = (error = 'Protocol history is unavailable.'): TvlHistory => ({ points: [], asOf, error });
  if (!assets.length || !Number.isFinite(asOf) || asOf < TVL_HISTORY_START || expectedUsd == null || !Number.isFinite(expectedUsd)) return unavailable();
  const byChain = new Map(snapshots.map(snapshot => [Number(snapshot.chainId), snapshot]));
  const changes = new Map<number, number>();
  const seen = new Set<string>();
  let currentTotal = 0;
  try {
    for (const asset of assets) {
      const key = `${asset.chainId}:${asset.tokenAddress.toLowerCase()}`;
      const snapshot = byChain.get(asset.chainId);
      const decimals = asset.tvlDecimals;
      if (seen.has(key) || !snapshot || decimals == null || !Number.isInteger(decimals) || decimals < 0 || decimals > 36
        || !/^\d+$/.test(asset.tvlRaw ?? '') || asset.tvlUsd == null || !Number.isFinite(asset.tvlUsd) || asset.tvlUsd < 0) return unavailable();
      seen.add(key);
      const target = BigInt(asset.tvlRaw!);
      const history = buildPoolTvlHistory(snapshot, asset.chainId, asset.tokenAddress, decimals);
      if (history.error) return unavailable();
      const observations = history.points.filter(point => point.time <= asOf);
      const balance = observations.at(-1)?.raw ?? 0n;
      if (balance !== target) return unavailable('Protocol history is syncing with statistics.');
      const amount = Number(formatUnits(target, decimals));
      const unitPrice = amount > 0 ? asset.tvlUsd / amount : asset.tvlUnitPrice;
      if ((unitPrice == null || !Number.isFinite(unitPrice) || unitPrice <= 0) && observations.some(point => (point.raw ?? 0n) > 0n)) return unavailable('A price needed for protocol history is unavailable.');
      currentTotal += asset.tvlUsd;
      let previous = 0;
      for (const point of observations) {
        const value = point.value * (unitPrice ?? 0);
        changes.set(point.time, (changes.get(point.time) ?? 0) + value - previous);
        previous = value;
      }
    }
    if (Math.abs(currentTotal - expectedUsd) > 0.005) return unavailable('Protocol history is syncing with statistics.');
    let total = 0;
    const points: { time: number; value: number }[] = [];
    for (const [time, delta] of [...changes].sort(([a], [b]) => a - b)) {
      total += delta;
      if (!Number.isFinite(total) || total < -0.005) return unavailable();
      if (time < TVL_HISTORY_START) continue;
      if (!points.length && time > TVL_HISTORY_START) points.push({ time: TVL_HISTORY_START, value: Math.max(0, total - delta) });
      points.push({ time, value: Math.max(0, total) });
    }
    if (Math.abs(total - expectedUsd) > 0.005) return unavailable();
    if (!points.length) points.push({ time: TVL_HISTORY_START, value: expectedUsd });
    // Same verified valuation, rounded exactly as its source instead of retaining
    // floating-point accumulation dust from hundreds of historical changes.
    if (points.at(-1)!.time === asOf) points[points.length - 1].value = expectedUsd;
    else points.push({ time: asOf, value: expectedUsd });
    return { points, asOf };
  } catch { return unavailable(); }
}
