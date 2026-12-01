import type { EventSnapshotResponse } from './api-types';
import { formatUnits } from 'viem';
import { interpolateAssetsPerShare, sharesToAssets, type ShareRateSeries } from './share-rate-history';

export const TVL_HISTORY_START = Date.UTC(2026, 9, 20);

export type TvlPoint = { time: number; value: number; raw?: bigint; estimated?: boolean };
export type TvlHistory = { points: TvlPoint[]; asOf: number; error?: string };
const timestamp = (value: string) => /^\d+$/.test(value) ? Number(value) * (Number(value) < 1e12 ? 1000 : 1) : Date.parse(value);

/** Gross on-chain asset balance, including pending deposits. Never reprice old balances at today's rate. */
export function buildPoolTvlHistory(snapshot: EventSnapshotResponse, chainId: number, asset: string, decimals: number): TvlHistory {
  const asOf = timestamp(snapshot.generatedAt);
  const unavailable = (): TvlHistory => ({ points: [], asOf, error: 'Pool history is unavailable.' });
  if (String(chainId) !== snapshot.chainId || snapshot.hasMore || !Number.isFinite(asOf)
    || !Array.isArray(snapshot.deposits) || !Array.isArray(snapshot.transacts) || !Array.isArray(snapshot.ragequits)) return unavailable();
  const events: { time: number; delta: bigint; block: bigint; log: number }[] = [];
  const seen = new Map<string, string>();
  try {
    for (const [kind, rows] of [['deposit', snapshot.deposits], ['transact', snapshot.transacts], ['ragequit', snapshot.ragequits]] as const) {
      for (const row of rows) {
        // Shielded transfers can omit the asset when nothing leaves the pool.
        if (kind === 'transact' && 'withdrawnValue' in row && row.withdrawnValue === '0') continue;
        if (row.asset.toLowerCase() !== asset.toLowerCase()) continue;
        const raw = kind === 'deposit' && 'depositedValue' in row ? row.depositedValue : 'withdrawnValue' in row ? row.withdrawnValue : '';
        if (!/^\d+$/.test(raw)) return unavailable();
        const amount = BigInt(raw);
        if (amount === 0n) continue;
        const time = timestamp(row.blockTimestamp);
        if (!Number.isFinite(time) || time <= 0 || time > asOf || row.blockNumber === null) return unavailable();
        const block = BigInt(row.blockNumber);
        if (block > BigInt(snapshot.snapshotBlockNumber) || !Number.isInteger(row.logIndex)) return unavailable();
        const key = `${kind}:${row.txHash.toLowerCase()}:${row.logIndex}`;
        const signature = `${raw}:${time}:${block}`;
        if (seen.has(key)) { if (seen.get(key) !== signature) return unavailable(); continue; }
        seen.set(key, signature);
        events.push({ time, delta: kind === 'deposit' ? amount : -amount, block, log: row.logIndex });
      }
    }
    events.sort((a, b) => a.block < b.block ? -1 : a.block > b.block ? 1 : a.log - b.log);
    let balance = 0n;
    const points: TvlPoint[] = [];
    for (const event of events) {
      if (points.length && event.time < points[points.length - 1].time) return unavailable();
      balance += event.delta;
      if (balance < 0n) return unavailable();
      const value = Number(formatUnits(balance, decimals));
      if (!Number.isFinite(value)) return unavailable();
      if (points.at(-1)?.time === event.time) points[points.length - 1] = { time: event.time, value, raw: balance };
      else points.push({ time: event.time, value, raw: balance });
    }
    if (points.length && asOf > points[points.length - 1].time) points.push({ ...points[points.length - 1], time: asOf });
    return { points, asOf };
  } catch { return unavailable(); }
}

export function historyPlotState({ supported, pending, available, points, width }: {
  supported: boolean; pending: boolean; available: boolean; points: readonly TvlPoint[]; width: number;
}): 'loading' | 'empty' | 'ready' {
  if (!supported) return 'empty';
  if (pending) return 'loading';
  if (!available || !points.length || (points.length > 1 && points.at(-1)!.time <= points[0].time)) return 'empty';
  return width > 0 ? 'ready' : 'loading';
}

/** Clamp every chart range to launch, carrying its opening balance without changing accounting. */
export function windowTvlHistory(points: TvlPoint[], days: number | null): TvlPoint[] {
  if (!points.length) return points;
  const start = Math.max(TVL_HISTORY_START, days === null ? TVL_HISTORY_START : points[points.length - 1].time - days * 86400000);
  const index = points.findIndex(point => point.time >= start);
  if (index === -1) return [];
  if (index === 0) return points;
  if (points[index].time === start) return points.slice(index);
  return [{ ...points[index - 1], time: start }, ...points.slice(index)];
}

/** Convert only within sampled historical rate coverage; never substitute today's rate. */
export function underlyingTvlHistory(history: TvlHistory, series: ShareRateSeries | undefined): TvlHistory {
  if (history.error || !history.points.length) return history;
  const rates = series ? [...series.history, ...(series.current ? [series.current] : [])] : [];
  if (!series || rates.length < 2) return { points: [], asOf: history.asOf, error: 'Historical values are unavailable.' };
  const start = Math.max(history.points[0].time, rates[0].timestampSec * 1000);
  const end = Math.min(history.asOf, rates[rates.length - 1].timestampSec * 1000);
  if (end <= start) return { points: [], asOf: history.asOf, error: 'Historical values are unavailable.' };
  const times = [...new Set([start, end, ...history.points.map(p => p.time), ...rates.map(p => p.timestampSec * 1000)])].filter(t => t >= start && t <= end).sort((a, b) => a - b);
  let index = 0;
  const points: TvlPoint[] = [];
  for (const time of times) {
    while (index + 1 < history.points.length && history.points[index + 1].time <= time) index++;
    const raw = history.points[index].raw;
    const rate = interpolateAssetsPerShare(rates, { timestampSec: time / 1000 });
    if (raw === undefined || rate === null) return { points: [], asOf: end, error: 'Historical values are unavailable.' };
    points.push({ time, value: Number(formatUnits(sharesToAssets(raw, rate, series.ref.shareDecimals), series.ref.underlyingDecimals)) });
  }
  return { points, asOf: end };
}

/** A small, readable 1/2/5 axis, including sub-unit pools. */
export function tvlAxis(maximum: number) {
  const target = maximum > 0 && Number.isFinite(maximum) ? maximum / 4 : 0.25;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const factor = target / magnitude;
  const step = (factor <= 1 ? 1 : factor <= 2 ? 2 : factor <= 5 ? 5 : 10) * magnitude;
  const ceiling = Math.max(step, Math.ceil(maximum / step) * step);
  const ticks = Array.from({ length: Math.round(ceiling / step) + 1 }, (_, i) => Number((i * step).toPrecision(12)));
  return { ceiling, ticks };
}

/** O(log n) lookup for pointer inspection, without copying/reversing the series. */
export function tvlPointIndex(points: readonly TvlPoint[], time: number) {
  let lo = 0, hi = points.length - 1;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (points[mid].time <= time) lo = mid; else hi = mid - 1; }
  return lo;
}
