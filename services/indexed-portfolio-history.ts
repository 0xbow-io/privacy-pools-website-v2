import { formatUnits } from 'viem';
import type { ProtocolTvlPage, HistoricalPriceComponent } from './protocol-tvl-history';
import type { TvlPoint } from './pool-tvl-history';

export type DatedHolding = { chainId: number; token: string; raw: bigint; created: number; spent: number | null; closed: boolean };
export type PortfolioPriceHistory = Omit<ProtocolTvlPage, 'series'> & {
  series: Pick<ProtocolTvlPage['series'][number], 'at' | 'priced' | 'components'>[];
};

export function lastHourlyObservation<T extends { observationTimestamp: string; observationBlock: string }>(rows: readonly T[], day: number) {
  // Rows are ordered by public row ID. Compare timestamps explicitly across indexer repairs.
  let best: T | undefined;
  let bestTime = day - 2 * 3_600_000;
  for (const row of rows) {
    const time = Date.parse(row.observationTimestamp);
    if (time > bestTime && time <= day && /^\d+$/.test(row.observationBlock)) {
      bestTime = time;
      best = row;
    }
  }
  return best;
}

function usd8(raw: bigint, component?: HistoricalPriceComponent): bigint | null {
  if (!component || !['chainlink', 'stablecoin-peg', 'fixed'].includes(component.priceSource)) return null;
  const { decimals, priceDecimals, underlyingDecimals, kind } = component;
  const valid = (value: number | undefined): value is number => value !== undefined && Number.isInteger(value) && value >= 0 && value <= 36;
  if (!valid(decimals) || !valid(priceDecimals) || !/^\d+$/.test(component.price) || BigInt(component.price) <= 0n) return null;
  let units = raw;
  let scale = decimals;
  if (kind === 'erc4626') {
    if (!valid(underlyingDecimals) || !/^\d+$/.test(component.assetsPerShareUnit ?? '') || BigInt(component.assetsPerShareUnit!) <= 0n) return null;
    units = raw * BigInt(component.assetsPerShareUnit!) / (10n ** BigInt(decimals));
    scale = underlyingDecimals;
  } else if (kind !== 'token') return null;
  return units * BigInt(component.price) * 100000000n / (10n ** BigInt(scale + priceDecimals));
}

/** Reconstruct approved-note lifetimes at the prices and vault rates actually published for that day. */
export function indexedPortfolioHistory(page: PortfolioPriceHistory | undefined, holdings: DatedHolding[], start: number, now: number): TvlPoint[] {
  if (!page || page.seriesHasMore || page.priceRule !== 'chainlink-served-at-sample' || page.sampleIntervalSeconds !== 86400
    || !holdings.length || holdings.some(n => n.spent !== null && n.spent < n.created)) return [];
  // Advance note changes once. Pricing each daily sample then scales with held assets, not note count.
  let reliableFrom = start;
  for (const note of holdings) {
    if (note.created > 0) continue;
    // An undated note can no longer affect balances from its verified spend onward.
    if (!note.closed || !note.spent) return [];
    reliableFrom = Math.max(reliableFrom, note.spent);
  }
  const changes = holdings.flatMap(note => {
    if (!(note.created > 0)) return [];
    const asset = note.chainId + ':' + note.token.toLowerCase();
    const events = [{ time: note.created, asset, delta: note.raw, unknown: note.closed && note.spent === null }];
    if (note.spent !== null) events.push({ time: note.spent, asset, delta: -note.raw, unknown: false });
    return events;
  }).sort((a, b) => a.time - b.time);
  const balances = new Map<string, bigint>();
  const points: TvlPoint[] = [];
  let cursor = 0, lastSample = 0;
  for (const sample of page.series) {
    if (!sample.priced || !sample.components || !/^0x[\da-f]{64}$/i.test(sample.at)) continue;
    const time = Number(BigInt(sample.at)) * 1000;
    if (!Number.isSafeInteger(time) || time < reliableFrom || time > now) continue;
    if (time <= lastSample) return [];
    lastSample = time;
    while (cursor < changes.length && changes[cursor].time <= time) {
      const event = changes[cursor++];
      if (event.unknown) return points;
      const raw = (balances.get(event.asset) ?? 0n) + event.delta;
      if (raw === 0n) balances.delete(event.asset);
      else balances.set(event.asset, raw);
    }
    const byAsset = new Map(sample.components.map(c => [c.chainId + ':' + c.asset.toLowerCase(), c]));
    let total = 0n, complete = true;
    for (const [asset, raw] of balances) {
      const value = usd8(raw, byAsset.get(asset));
      if (value === null) { complete = false; break; }
      total += value;
    }
    if (complete) points.push({ time, value: Number(formatUnits(total, 8)), estimated: true });
  }
  return points;
}
