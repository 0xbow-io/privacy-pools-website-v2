// nw-keep(platform-css): preparedAmountData forwards only the exact prepared-amount data attribute on web.
import { ActionButton, ActionTabButton, AmountPanel, AmountInput, AmountMetadata, AmountPreset } from '@/components/ui/action-controls';
import { AssetSelector } from '@/components/ui/asset-selector';
import { useShareAmountField } from '@/hooks/use-share-amount-field';
// RULE (Pat 2026-10-21): underlying is DISPLAY ONLY. All maths, MAX,
// amounts, validation, quotes, relayer and on-chain values stay in shares
// (exact strings/bigints). Never convert an amount to underlying and back,
// never feed a displayed underlying figure into an operation.
// Display headlines use underlying through shareBalanceDisplay; shares appear
// only in the (i) hint, in fields labelled with the share symbol, or while the
// rate is unknown. Never print a share count under the underlying symbol.
import { useBalanceDisplay } from '@/hooks/use-balance-display';
import { sameSymbol } from '@/services/symbol-match';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { formatUnits } from 'viem';
import { Card } from '@/components/ui/card';
import { usePools } from '@/components/pools-provider';
import { getTokenMetadataBySymbol } from '@/config/tokens';
import { intentSwapsEnabledForChain } from '@/config/intent-swaps';
import { swapSurfaceEnabled } from '@/config/intent-lockdown';
import { useChainRouter } from '@/hooks/use-chain-router';
import { parseTokenAmount, sanitizeAmountInput } from '@/services/token-amount';
import { displayTokenSymbol} from '@/services/share-display';
import { FigureText } from '@/components/ui/share-figure';
import { LOADING_FIGURE, stripAmountSeparators, typedAmountDisplay } from '@/services/token-format';
import { formatUsdBalance } from '@/services/format-fiat';
import { preparedAmountData } from '@/services/prepared-amount-data';

/**
 * Always-visible action panel for a pool page — the pool-scoped cousin of the
 * home page's ActionHub (components/home/action-hub.tsx): pick an action, type
 * an amount, press the CTA and the matching modal opens pre-filled.
 *
 * Deliberately money-dumb: it owns NO transaction, proof, relay or submit
 * logic, and it does not open modals itself. Launching is the OWNER's job —
 * the page passes `onLaunch`, so every action reaches its modal through the
 * page's existing wallet-connect gate (`gated()` in pool-page-content.tsx,
 * hardened for Sui in bccccfd). There is deliberately no second path.
 */
export type PoolPanelAction = 'deposit' | 'withdraw' | 'transfer' | 'swap' | 'request';

type Tab = {
  key: PoolPanelAction;
  label: string;
  cta: string;
  hint: string;
  /** Spends the SHIELDED balance → percentage chips + the funded-action gate. */
  spendsPool: boolean;
  showAmount: boolean;
};

const TABS: readonly Tab[] = [
  { key: 'deposit', label: 'Deposit', cta: 'Review deposit', hint: 'Funds enter the pool and join the crowd.', spendsPool: false, showAmount: true },
  { key: 'withdraw', label: 'Withdraw', cta: 'Review withdrawal', hint: 'Exit to any address with a private proof.', spendsPool: true, showAmount: true },
  { key: 'transfer', label: 'Transfer', cta: 'Review transfer', hint: 'Move value inside the pool. No public trace.', spendsPool: true, showAmount: true },
  // Intent swaps: flag-gated (EXPO_PUBLIC_INTENT_SWAPS) AND EVM-only — the tab
  // is filtered out below by exactly the rule action-hub / my-privacy-pools
  // already use, never a second one.
  { key: 'swap', label: 'Swap', cta: 'Review swap', hint: 'Exit to a different token via a proof-bound route.', spendsPool: true, showAmount: true },
  { key: 'request', label: 'Request', cta: 'Create a request', hint: 'Share a link, get paid privately.', spendsPool: false, showAmount: false },
];

/** Quick-fill fractions of the spendable balance. 100 = MAX. */
const PERCENTS: readonly { label: string; value: number }[] = [
  { label: '25%', value: 25 },
  { label: '50%', value: 50 },
  { label: '75%', value: 75 },
  { label: 'MAX', value: 100 },
];

// On Sui the pool serves exactly one asset: native SUI in MIST (9 decimals).
// The EVM token registry has no entry for it (config/tokens.ts), which is why
// action-hub keeps a Sui-only token list — same reason, same constant.
const SUI_DECIMALS = 9;

// RN-web only style for stripping the browser focus ring; cast needed for
// React Native Web compatibility (web-only CSS property).

export function PoolActionPanel({
  poolToken,
  tokenPriceUsd,
  depositPriceUsd,
  depositSymbol,
  depositDecimals,
  actionsDisabled,
  balanceLoading = false,
  onLaunch,
}: {
  /** The pool page's asset — the panel is single-asset by construction. */
  poolToken: string;
  /** USD price for ONE unit of the pool asset as the spend tabs denominate it (a share on a share pool). */
  tokenPriceUsd: number;
  /**
   * Deposit denomination when it differs from the pool asset: on a share pool a
   * deposit is paid in the UNDERLYING (USDC), so its preview prices and labels
   * the amount as USDC, not as ppUSDC (codex on 523ba00). Defaults to the pool asset.
   */
  depositPriceUsd?: number;
  depositSymbol?: string;
  depositDecimals?: number;
  /**
   * Stage-aware gate from services/action-gate.ts (fundedActionsDisabled):
   * nothing spendable → the pool-spending CTAs are inert. Same flag the page's
   * action bar consumes; never recomputed here.
   */
  actionsDisabled: boolean;
  balanceLoading?: boolean;
  /**
   * Opens the action's modal. The OWNER supplies this so the launch keeps
   * running through the page's existing wallet-connect gate.
   */
  onLaunch: (action: PoolPanelAction, amount: string) => void;
}) {
  const { data, isLoading: poolsLoading } = usePools();
  const symbol = poolToken.toUpperCase();

  // Availability: the swap tab needs the flag AND a configured processor for
  // the chain the swap FLOW acts on — the app's active chain (the pool's
  // chain on this page), matching action-hub and the swap modal itself. It
  // briefly gated on useChainId() (the wagmi store), which advertised a tab
  // whose modal then ran on a different chain whenever store and selection
  // split. EVM-only either way.
  const { isSui: isSuiChain, isStellar, activeChainId } = useChainRouter();
  const isSui = isSuiChain || isStellar;
  const swapAvailable = intentSwapsEnabledForChain(activeChainId) && !isSui;
  // The Swap tab exists only when swaps can actually run here. The intent
  // LOCKDOWN hides it (config/intent-lockdown.ts); ?swap=true lifts it.
  const swapSurface = swapSurfaceEnabled();
  const tabs = useMemo(
    () => TABS.filter((t) => t.key !== 'swap' || (swapSurface && swapAvailable)),
    [swapSurface, swapAvailable],
  );

  const [requested, setRequested] = useState<PoolPanelAction>('deposit');
  // A tab that stops being available (swap flag flips, chain switches to Sui)
  // degrades to Deposit rather than leaving a selected-but-hidden tab.
  const action = tabs.some((t) => t.key === requested) ? requested : 'deposit';
  const active = TABS.find((t) => t.key === action)!;
  // What the typed amount IS on the active tab: the pool asset on spend tabs,
  // the underlying on Deposit (when the page says so).
  const amountSymbol = active.spendsPool ? symbol : (depositSymbol ?? symbol).toUpperCase();
  const amountPriceUsd = active.spendsPool ? tokenPriceUsd : (depositPriceUsd ?? tokenPriceUsd);

  const poolDecimals = isStellar
    ? 7
    : isSui
    ? SUI_DECIMALS
    : getTokenMetadataBySymbol(symbol, activeChainId)?.decimals ?? 18;
  // A Deposit on a share pool is typed in the UNDERLYING (6 for USDC, not the
  // share's 18): the deposit modal re-clamps the prefill at that precision, so
  // clamp here the same way or the panel accepts digits the modal drops.
  const decimals = active.spendsPool ? poolDecimals : (depositDecimals ?? poolDecimals);

  // Raw keystrokes as typed; everything downstream reads `amount`, the same
  // value re-clamped to the asset's CURRENT precision at read time. That keeps
  // the field at the asset's decimals if the resolved precision ever changes
  // (chain selection settling — over-precision input parses to 0n downstream)
  // without a setState-in-effect cascade.
  const [typedAmount, setTypedAmount] = useState('');
  const amount = sanitizeAmountInput(typedAmount, decimals);

  // Spendable = the provider's EXACT active balance for this asset (never the
  // rounded display value, never pending): the same field action-hub's
  // tap-to-max consumes. Not re-derived here.
  // Chain-matched: myPools spans chains now, and a symbol held only on
  // another chain would otherwise feed this form's max-fill (kimi review,
  // finding 2) — the proof can only spend the ACTIVE chain's notes.
  const pool = data.myPools.find((p) => sameSymbol(p.name, symbol) && p.chainId === activeChainId);
  const spendableExact = pool?.balanceTokenExact ?? '0';
  const balanceDisplay = useBalanceDisplay(activeChainId);
  const balanceView = balanceDisplay(spendableExact, symbol, activeChainId, pool?.tokenAddress);
  const balancePending = balanceLoading || poolsLoading || balanceView.loading;
  // Swap is typed in the coin too ("10 USDC", never 10 shares) and hands exact
  // shares to the swap modal; like the hub's Swap tab it is never cut to the
  // balance, so the swap flow's own insufficient-balance error answers it.
  const amountField = useShareAmountField({ amount, symbol, chainId: activeChainId, maxSharesExact: spendableExact, capKnown: !balancePending, onAmountResolved: setTypedAmount,
    underlyingEntry: action === 'withdraw' || action === 'transfer' || action === 'swap', clampToMax: action !== 'swap' });

  /**
   * Fill the amount with a fraction of the spendable balance. Base-unit
   * integer math with floor division, so a quick-fill can NEVER exceed the
   * real balance, and the value still lands in state through the shared
   * sanitizer — no raw writes.
   */
  const fillPercent = (percent: number) => {
    if (balancePending) return;
    const base = parseTokenAmount(spendableExact, decimals);
    // Nothing spendable → leave the field alone rather than typing a "0".
    if (base === 0n) return;
    const part = percent >= 100 ? base : (base * BigInt(percent)) / 100n;
    setTypedAmount(sanitizeAmountInput(formatUnits(part, decimals), decimals));
  };

  const amountNum = parseFloat(amount) || 0;
  const ctaDisabled = active.spendsPool && (actionsDisabled || balancePending);

  return (
    <Card noPadding testID="pool-action-panel" className="w-full">
      <View accessibilityRole="tablist" className="flex-row flex-wrap px-[12px] pt-[12px]">
        {tabs.map(t => <View key={t.key} className="min-w-[64px] flex-1">
          <ActionTabButton compact narrow staticThumb selected={t.key === action} onPress={() => setRequested(t.key)}>{t.label}</ActionTabButton>
        </View>)}
      </View>
      <View className="gap-[16px] p-[16px]">
        <Text className="font-pp-sans text-[14px] leading-[20px] text-text-secondary">{active.hint}</Text>
        {active.showAmount ? <AmountPanel compact focusWithin>
          <View className="flex-row items-center gap-[8px]">
            <AmountInput compact
              value={typedAmountDisplay(active.spendsPool ? amountField.value : amount)}
              onChangeText={(raw) => { const text = stripAmountSeparators(raw); setTypedAmount(sanitizeAmountInput(active.spendsPool ? amountField.toShares(text) : text, decimals)); }}
              keyboardType="decimal-pad" accessibilityLabel={`Amount to ${action}`}
              className="min-w-0 flex-1" testID="pool-amount-input" {...preparedAmountData(amount)} />
            <AssetSelector symbol={amountSymbol} chainId={activeChainId} label={active.spendsPool ? amountField.unitLabel : displayTokenSymbol(amountSymbol)} />
          </View>
          <View className="flex-row flex-wrap items-center justify-between gap-[8px]">
            <AmountMetadata>{(active.spendsPool && balanceView.loading) || (amountNum > 0 && data.pricesLoading) ? <FigureText text={LOADING_FIGURE} /> : formatUsdBalance(active.spendsPool ? balanceDisplay(amount || '0', symbol, activeChainId).usd : amountNum * amountPriceUsd)}</AmountMetadata>
            <View className="flex-row flex-wrap items-center gap-[6px]">
              <AmountMetadata>{active.spendsPool ? <FigureText text={`Spendable: ${balancePending ? LOADING_FIGURE : balanceView.text}`} /> : 'From your wallet balance'}</AmountMetadata>
            </View>
          </View>
          {active.spendsPool && <View className="flex-row flex-wrap gap-[8px]">
            {PERCENTS.map(p => <AmountPreset key={p.label} onPress={() => fillPercent(p.value)} accessibilityLabel={`Fill ${p.label} of the spendable balance`}>{p.label}</AmountPreset>)}
          </View>}
        </AmountPanel> : <View className="gap-[8px] rounded-inner bg-background-secondary p-[16px]">
          <Text className="font-pp-sans-medium text-[18px] leading-[24px] text-text">Request a private payment</Text>
          <Text className="font-pp-sans text-[14px] leading-[20px] text-text-secondary">Share a payment link. Review identity details before sharing.</Text>
        </View>}
        <ActionButton onPress={() => onLaunch(action, amount)} disabled={ctaDisabled}>{active.cta}</ActionButton>
        {ctaDisabled && !balancePending && <Text className="font-pp-sans text-[14px] leading-[20px] text-text-secondary text-center">Nothing spendable yet. Deposit first.</Text>}
      </View>
    </Card>
  );
}
