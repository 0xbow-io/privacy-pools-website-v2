import { EMPTY_STATE_COPY } from '@/constants/empty-state-copy';
import { usePoolSession } from '@/hooks/use-pool-session';
import { FinancialMetric } from '@/components/ui/asset-ledger';
import { ChartCaption } from '@/components/ui/attribution-link';
import React, { useMemo, useState } from 'react';
import { SHEET_MAX_WIDTH } from '@/components/ui/dialog-actions';
import { View, Text, useWindowDimensions } from 'react-native';
import { useRouter, type Href } from 'expo-router';

import { usePools } from '@/components/pools-provider';
import { useOpenDepositModal } from '@/components/deposit-modal-provider';
import { usePayroll } from '@/hooks/use-payroll';
import { useChainRouter } from '@/hooks/use-chain-router';
import { getChainConfig } from '@/config/chains';
import { formatShortDate } from '@/components/payroll/format';
import { usePayrollDisplayCurrency } from '@/components/payroll/use-display-currency';
import { NATIVE_ASSET_ADDRESS , isStablecoin } from '@/config/tokens';
import { PayrollOutflowPlot } from './outflow-plot';
import { PCard, PButton, PSegmented, CardTitle, CardEmptyState } from '@/components/payroll/ui';

function usdRate(currency: string, ethPrice: number): number {
  const c = currency.toUpperCase();
  if (c === 'ETH' || c === 'WETH') return ethPrice;
  // $1 only for actual stables (codex): cBTC was valued at $1. Unknown
  // non-stables contribute $0 (honest 'unavailable') rather than a made-up rate.
  return isStablecoin(c) ? 1 : 0;
}

const overviewRow = "w-full flex-row items-center justify-between gap-[8px] min-[541px]:w-auto min-[541px]:min-w-[180px] min-[541px]:flex-1 min-[541px]:basis-[180px] min-[541px]:flex-col min-[541px]:items-start min-[541px]:gap-[16px]";

type Range = '3m' | '6m' | '12m' | 'ytd';
const RANGE_OPTIONS = [
  { value: '3m', label: '3M' },
  { value: '6m', label: '6M' },
  { value: '12m', label: '12M' },
  { value: 'ytd', label: 'YTD' },
] as const;
const RANGE_CAPTION: Record<Range, string> = {
  '3m': 'Last 3 months',
  '6m': 'Last 6 months',
  '12m': 'Last 12 months',
  ytd: 'This year',
};

export function PayrollDashboard() {
  const phone = useWindowDimensions().width <= SHEET_MAX_WIDTH;
  const router = useRouter();
  const { data, isLoading: poolsLoading } = usePools();
  const { keysReady } = usePoolSession();
  const treasuryLoading = poolsLoading || (keysReady && !data.holdingsReady) || data.pricesLoading || data.myPoolsStats.acceptedFundsValue.includes('…');
  const { activeChainId } = useChainRouter();
  const openDepositModal = useOpenDepositModal();
  const { employees, runs } = usePayroll();
  const { format, formatFull } = usePayrollDisplayCurrency();
  const [range, setRange] = useState<Range>('6m');

  const ethPrice = data.priceMap?.[NATIVE_ASSET_ADDRESS.toLowerCase()] ?? data.priceMap?.['eth'] ?? 3000;

  const active = useMemo(() => employees.filter((e) => e.status === 'active'), [employees]);

  // Upcoming payroll: sum of active salaries.
  const upcomingUsd = active.reduce((s, e) => s + e.salary * usdRate(e.currency, ethPrice), 0);

  // How many months of history to chart, from the range filter. YTD counts
  // January of the current year through the current month.
  const rangeMonths = useMemo(() => {
    if (range === '3m') return 3;
    if (range === '12m') return 12;
    if (range === 'ytd') return new Date().getMonth() + 1;
    return 6;
  }, [range]);

  // Outflow over the selected window (USD), from recorded runs.
  const outflow = useMemo(() => {
    const months: { key: string; label: string; value: number }[] = [];
    const now = new Date();
    for (let i = rangeMonths - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleString(undefined, { month: 'short' }), value: 0 });
    }
    const idx = new Map(months.map((m, i) => [m.key, i] as const));
    for (const r of runs) {
      const d = new Date(r.date);
      const i = idx.get(`${d.getFullYear()}-${d.getMonth()}`);
      if (i == null) continue;
      for (const it of r.items) {
        // Realized outflow only (codex round 3): pending and failed items
        // were charted as money paid the moment a run was created.
        if (it.status !== 'paid') continue;
        months[i].value += it.amount * usdRate(it.currency, ethPrice);
      }
    }
    return months;
  }, [runs, ethPrice, rangeMonths]);

  // Both figures are scoped to the selected window, so switching the range
  // actually changes them: total outflow in the window, and the average per
  // month that ran a payroll inside it.
  const rangeTotal = outflow.reduce((s, m) => s + m.value, 0);
  const monthsWithRuns = outflow.filter((m) => m.value > 0).length;
  const avgPaid = monthsWithRuns ? rangeTotal / monthsWithRuns : 0;

  const lastDay = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0)
    .toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  // The most recent run WITH at least one paid item, for the "last payroll"
  // column — a never-clicked pending run is an obligation, not a payroll.
  const lastRun = runs.find((r) => r.items.some((it) => it.status === 'paid')) ?? null;
  const lastRunUsd = lastRun
    ? lastRun.items.reduce((s, it) => s + (it.status === 'paid' ? it.amount * usdRate(it.currency, ethPrice) : 0), 0)
    : 0;
  // Count PAID rows only — a partially paid run showed the paid amount
  // beside the full recipient count (codex).
  const lastRunPaidCount = lastRun ? lastRun.items.filter((it) => it.status === 'paid').length : 0;
  const viewHistory = () => router.push('/payroll/history' as Href);

  // The treasury is the same Privacy Pools balance the home widget deposits
  // into; openDepositModal runs the connect + signature gates and the provider
  // renders the shared deposit flow, so the user never leaves payroll.
  // Scoped to the chain payroll actually runs on: `myPools` spans chains now
  // (multichain balances, 2026-08-18), so a row count claimed "Available in
  // Privacy Pools" — and demoted the Fund CTA — on a chain whose treasury is
  // empty (qwen3.8 confirmation review). The figure beside it stays the
  // account-wide total, so say which chain is unfunded rather than implying
  // the money is gone.
  const treasuryFunded = data.myPools.some(
    (p) => p.chainId === activeChainId && (parseFloat(p.balanceTokenExact) || 0) > 0,
  );
  const treasuryChainName = getChainConfig(activeChainId)?.displayName ?? 'this network';
  const runPayroll = () => router.push('/payroll/run' as Href);

  const rangeControl = <PSegmented compact={phone} accessibilityLabel="Payroll outflow range" value={range} onChange={setRange} options={RANGE_OPTIONS} />;
  const plot = <PayrollOutflowPlot compact={phone} data={outflow} format={format} formatFull={formatFull} />;
  const paidLabel = range === 'ytd' ? 'Paid this year' : `Paid in the ${RANGE_CAPTION[range].toLowerCase()}`;
  const figures = <View className={phone ? 'gap-[6px]' : 'gap-[24px]'}>
    {([[paidLabel, rangeTotal], ['Avg / month', avgPaid]] as const).map(([label, value]) =>
      <View key={label} className={phone ? 'flex-row items-center justify-between gap-[8px]' : 'gap-[4px]'}>
        <Text className="font-pp-sans-medium text-[12px] text-text-secondary">{label}</Text>
        <Text className="font-pp-sans-bold text-[22px] leading-[24px] text-text">{formatFull(value)}</Text>
      </View>)}
  </View>;
  return (
    <View className="gap-[18px]">
      {/* The three things you need to run payroll on-chain: what's in the
          treasury (and fund it), what the last run was, and what the next run
          is. Three parallel columns, each with its own amount and action. */}
      <PCard>
        <View className="flex-row flex-wrap items-stretch gap-x-[32px] gap-y-[24px]">
          {/* Treasury */}
          <View className={overviewRow}>
            <View className="min-w-0 flex-1 min-[541px]:flex-none">
              <FinancialMetric label="Treasury" loading={treasuryLoading} value={keysReady && data.myPoolsStats.acceptedFundsValue !== '—' ? format(data.myPoolsStats.acceptedFundsUsd) : null} detail={!keysReady ? 'Sign in to view treasury' : treasuryFunded ? 'Available in Privacy Pools' : `Not funded on ${treasuryChainName} yet`} />
            </View>
            <PButton label="Fund treasury" icon="plus" variant={treasuryFunded ? 'outline' : 'primary'} onPress={() => openDepositModal()} className="self-center min-[541px]:self-start" />
          </View>

          <View className="-my-[24px] hidden w-px self-stretch bg-border-light sm:flex" />

          {/* Last payroll */}
          <View className={overviewRow}>
            <View className="min-w-0 flex-1 min-[541px]:flex-none">
              <FinancialMetric label="Last payroll" value={lastRun ? formatFull(lastRunUsd) : format(0)} detail={lastRun ? `${formatShortDate(lastRun.date)} for ${lastRunPaidCount} ${lastRunPaidCount === 1 ? 'payee' : 'payees'}` : 'No runs yet'} />
            </View>
            {lastRun ? (
              <PButton label="View history" icon="clock" variant="outline" onPress={viewHistory} className="self-center min-[541px]:self-start" />
            ) : <View className="h-0" />}
          </View>

          <View className="-my-[24px] hidden w-px self-stretch bg-border-light sm:flex" />

          {/* Next payroll */}
          <View className={overviewRow}>
            <View className="min-w-0 flex-1 min-[541px]:flex-none">
              <FinancialMetric label="Next payroll" value={active.length ? formatFull(upcomingUsd) : format(0)} detail={active.length ? `${lastDay} for ${active.length} ${active.length === 1 ? 'payee' : 'payees'}` : 'No active payees'} />
            </View>
            <PButton label="Run payroll" icon="send" variant={treasuryFunded ? 'primary' : 'outline'} onPress={runPayroll} className="self-center min-[541px]:self-start" />
          </View>
        </View>
      </PCard>

      {/* Outflow trend. The window's paid total and monthly average sit in the
          header beside the range toggle, so the chart owns the full width below
          instead of a near-empty summary row stranded on the left. */}
      <PCard>
        {runs.length ? (
          phone ? <View className="gap-[12px]">
            <View className="flex-row flex-wrap items-center justify-between gap-[4px]"><CardTitle>Payroll outflow</CardTitle>{rangeControl}</View>
            {plot}
            {figures}
          </View> : <View className="flex-row flex-wrap items-stretch gap-x-[32px] gap-y-[20px]">
            <View className="min-w-0 w-full sm:min-w-[260px] flex-1 gap-[16px]">
              <CardTitle>Payroll outflow</CardTitle>
              {plot}
            </View>
            <View className="hidden w-px self-stretch bg-border-light sm:flex" />
            <View className="items-start justify-between gap-[32px]">{rangeControl}{figures}</View>
          </View>
        ) : (
          <View className="gap-[16px]">
            <CardTitle>Payroll outflow</CardTitle>
            <CardEmptyState description={EMPTY_STATE_COPY.payrollRuns} />
          </View>
        )}
      </PCard>

      <ChartCaption>All payroll data is stored only on this device. Treasury figures come from your Privacy Pools balance.</ChartCaption>
    </View>
  );
}
