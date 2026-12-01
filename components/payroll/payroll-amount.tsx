import { View } from 'react-native';
import { AssetValue } from '@/components/ui/asset-ledger';
import { TokenNetworkIcon } from '@/components/ui/token-network-icon';
import { getTokenMetadataBySymbol } from '@/config/tokens';
import { networkChainId } from '@/services/payroll-store';
import { priceFromMap } from '@/services/price-map-merge';
import { fmtToken } from './ui';

export function payrollAmount(amount: number, currency: string, chainId: number | undefined, prices: Readonly<Record<string, number>>) {
  const token = getTokenMetadataBySymbol(currency, chainId);
  const price = priceFromMap(prices, { chainId, address: token?.address, symbol: currency });
  return { amount, currency, chainId, usd: amount === 0 ? 0 : price === undefined ? null : amount * price };
}

type Amount = ReturnType<typeof payrollAmount>;

export function payrollAssetTotals(items: readonly { amount: number; currency: string; network: string; chainId?: number }[], prices: Readonly<Record<string, number>>) {
  const totals = new Map<string, Amount>();
  for (const item of items) {
    const amount = payrollAmount(item.amount, item.currency, item.chainId ?? networkChainId(item.network), prices);
    const total = totals.get(item.currency);
    if (!total) totals.set(item.currency, amount);
    else {
      total.amount += amount.amount;
      total.usd = total.usd === null || amount.usd === null ? null : total.usd + amount.usd;
      if (total.chainId !== amount.chainId) total.chainId = undefined;
    }
  }
  return Array.from(totals.values());
}

export function PayrollAmount({ amount, formatFull, compact = false, monthly = false }: {
  amount: Amount; formatFull: (usd: number) => string; compact?: boolean; monthly?: boolean;
}) {
  return <View className="min-w-0 shrink flex-row items-center gap-[8px]">
    <TokenNetworkIcon symbol={amount.currency} chainId={amount.chainId} size={compact ? 24 : 32} />
    <AssetValue align="left" dense={compact} quantity={fmtToken(amount.amount, amount.currency) + (monthly ? '/mo' : '')}
      value={amount.usd === null ? 'Unavailable' : formatFull(amount.usd)} />
  </View>;
}
