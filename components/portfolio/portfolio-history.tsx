import { useIndexedPortfolioHistory } from '@/hooks/use-indexed-portfolio-history';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import { useSdkContext } from '@/components/sdk-provider';
import { usePools } from '@/components/pools-provider';
import { usePortfolio } from '@/components/portfolio-provider';
import { TvlHistoryChart } from '@/components/pools/pool-tvl-chart';
import { ACTIVE_APP_ENVIRONMENT } from '@/config/app-environment';
import { snapshotTimestampToMs } from '@/services/outgoing-transfers';
import { OBSERVATION_DAY, observationVault } from '@/services/portfolio-observations';
import type { TvlPoint } from '@/services/pool-tvl-history';

export function PortfolioHistory({ locked }: { locked: boolean }) {
  const { sessionAddress, sessionTarget, keystoreManager, keysReady, isInitialized, isInitializing, sessionResuming, isSyncing, error: sessionError } = useSdkContext();
  const { data } = usePools();
  const { positions, totalValue, isLoading, refreshingHoldings, error } = usePortfolio();
  const vault = useMemo(() => {
    if (!keysReady || !isInitialized || !keystoreManager || !sessionAddress
      || sessionTarget?.address.toLowerCase() !== sessionAddress.toLowerCase()) return null;
    return observationVault(keystoreManager.getViewingKeyPair().privateKey, sessionAddress, ACTIVE_APP_ENVIRONMENT);
  }, [sessionAddress, sessionTarget?.address, keysReady, isInitialized, keystoreManager]);

  const start = useMemo(() => data.myDeposits.reduce((earliest, deposit) => {
    const time = snapshotTimestampToMs(deposit.blockTimestamp);
    return time > 0 && time < earliest ? time : earliest;
  }, Infinity), [data.myDeposits]);
  const pending = isLoading || refreshingHoldings || isSyncing || data.historyPendingChainIds.length > 0;
  const priced = data.portfolioClassification === 'ready' && data.portfolioHoldingsReady && !error && !sessionError && !pending && Number.isFinite(totalValue) && totalValue >= 0
    && !positions.some(position => position.withdrawEnabled && (position.valueUnavailable || position.usdLoading || position.tokenLoading));

  const [day, setDay] = useState(() => Math.floor(Date.now() / OBSERVATION_DAY));
  useEffect(() => {
    const timer = setTimeout(() => setDay(Math.floor(Date.now() / OBSERVATION_DAY)), OBSERVATION_DAY - Date.now() % OBSERVATION_DAY + 1);
    return () => clearTimeout(timer);
  }, [day]);
  const [saved, setSaved] = useState<{ vault: typeof vault; points: TvlPoint[] } | null>(null);
  useEffect(() => {
    if (!vault) return;
    let active = true;
    async function read() {
      if (!vault) return [];
      const names = (await AsyncStorage.getAllKeys()).filter(name => name.startsWith(vault.prefix));
      const entries = names.length ? await AsyncStorage.multiGet(names) : [];
      return entries.flatMap(([name, record]) => {
        const point = record && vault.open(name, record);
        return point ? [point] : [];
      }).sort((a, b) => a.time - b.time);
    }
    void read().catch(() => []).then(points => { if (active) setSaved({ vault, points }); });
    return () => { active = false; };
  }, [vault]);
  const ready = !!vault && saved?.vault === vault;
  const [live, setLive] = useState<{ vault: typeof vault; point: TvlPoint } | null>(null);
  useEffect(() => {
    if (!ready || !vault || !priced || !Number.isFinite(start)) return;
    const point = { time: Date.now(), value: totalValue };
    if (point.time < start) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Timestamp this verified observation from the system clock even if persistence is unavailable.
    setLive({ vault, point });
    const name = vault.slot(point.time);
    // One immutable observation per UTC day. Reopening a tab never rewrites earlier days.
    let active = true;
    void AsyncStorage.getItem(name).then(async existing => {
      if (!active) return;
      const previous = existing && vault.open(name, existing);
      if (!previous) await AsyncStorage.setItem(name, vault.seal(point));
      if (active) setSaved(old => old?.vault === vault ? {
        vault, points: [...old.points.filter(p => Math.floor(p.time / OBSERVATION_DAY) !== Math.floor(point.time / OBSERVATION_DAY)), previous || point].sort((a, b) => a.time - b.time),
      } : old);
    }).catch(() => { /* The current observation remains available without persistence. */ });
    return () => { active = false; };
  }, [ready, vault, priced, start, totalValue, day]);

  const { points: reconstructed, pending: indexPending } = useIndexedPortfolioHistory(start, !!vault && !pending);
  const history = useMemo(() => {
    const current = ready && priced && live?.vault === vault && live.point.value === totalValue ? live.point : null;
    const points = (ready ? saved?.points ?? [] : [])
      .filter(point => point.time >= start && (!current || point.time < current.time));
    if (current) points.push(current);
    const observedDays = new Set(points.map(p => Math.floor(p.time / OBSERVATION_DAY)));
    const combined = [...reconstructed.filter(p => !observedDays.has(Math.floor(p.time / OBSERVATION_DAY))), ...points].sort((a, b) => a.time - b.time);
    return { points: combined, asOf: combined.at(-1)?.time ?? 0 };
  }, [reconstructed, ready, saved, live, vault, priced, start, totalValue]);
  const failed = !!error || !!sessionError || data.portfolioClassification === 'unavailable';
  const waiting = !failed && (pending || indexPending || ((!vault || !ready))
    || data.portfolioClassification === 'loading' || positions.some(position => position.usdLoading || position.tokenLoading)
    || (!!vault && priced && Number.isFinite(start) && (live?.vault !== vault || live.point.value !== totalValue)));
  // Retain the complete plotted series and its time range through a refresh.
  // Scope it to the unlocked vault so an identity change clears it immediately.
  const verified = !locked && vault && !waiting && !failed && history.points.length > 0;
  const [lastPlot, setLastPlot] = useState<{ vault: typeof vault; history: typeof history; start: number } | null>(null);
  if (verified && (lastPlot?.history !== history || lastPlot.vault !== vault || lastPlot.start !== start)) {
    setLastPlot({ vault, history, start });
  } else if (lastPlot && (locked || lastPlot.vault !== vault || (!waiting && !verified))) {
    setLastPlot(null);
  }
  const retained = waiting && !locked && vault && lastPlot?.vault === vault ? lastPlot : null;
  if (locked) return <TvlHistoryChart testID="portfolio-history" title="Portfolio value over time" currency="USD"
    pending={false} history={{ points: [], asOf: 0, error: 'Sign in to view portfolio history.' }} />;
  if (!sessionAddress && !isInitializing && !sessionResuming) return null;
  const message = failed || !data.portfolioHoldingsReady ? 'Portfolio history is unavailable.' : !Number.isFinite(start) ? 'History begins with your first deposit.' : 'No portfolio values have been observed yet.';
  return <TvlHistoryChart testID="portfolio-history" title="Portfolio value over time" currency="USD"
    observedSince={retained?.start ?? (Number.isFinite(start) ? start : 0)} pending={waiting && !retained}
    history={retained?.history ?? (history.points.length || waiting ? history : { ...history, error: message })} />;
}
