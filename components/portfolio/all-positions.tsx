import { useMeasuredWidth } from '@/hooks/use-measured-width';
import { EMPTY_STATE_COPY } from '@/constants/empty-state-copy';
import { PAGE_CONTENT_MAX_WIDTH } from '@/services/page-layout';
import { ActionButton } from '@/components/ui/action-controls';
import { PendingHoldings } from '@/components/ui/pending-holdings';
import { ledgerValueType, AssetIdentity, AssetValue, CompactMetricGrid, MetricStack } from '@/components/ui/asset-ledger';
// RULE (Pat 2026-10-21): underlying is DISPLAY ONLY. All maths, MAX,
// amounts, validation, quotes, relayer and on-chain values stay in shares
// (exact strings/bigints). Never convert an amount to underlying and back,
// never feed a displayed underlying figure into an operation.
// Display headlines use underlying through shareBalanceDisplay; shares appear
// only in the (i) hint, in fields labelled with the share symbol, or while the
// rate is unknown. Never print a share count under the underlying symbol.
// Exception: Withdraw/Send edits cross shareAmountFromUnderlying once; untouched
// MAX retains the original exact shares. USD edits use an exact decimal price
// in that same boundary. No other operation converts display back.
import { hubTokenCatalog, type HubAction } from '@/services/hub-token-catalog';
import { displayTokenSymbol } from '@/services/share-display';
import { swapSurfaceEnabled } from '@/config/intent-lockdown';
import { intentSwapsEnabledForChain } from '@/config/intent-swaps';
import { getChainConfig } from '@/config/chains';
import { getSuiTokenBySymbol } from '@/config/sui-tokens';
import { stellarWidgetPools } from '@/services/stellar-widget-pool';
import { PositionActions } from './position-actions';
import { useChainRouter } from '@/hooks/use-chain-router';
import { registerPoolHubHandoff, poolHubTabPath } from '@/services/pool-hub-handoff';
import { getPoolPath } from '@/config/pool-paths';
import { useState } from 'react';
import { useWindowDimensions, View, Text, Pressable } from 'react-native';

import { useRouter } from 'expo-router';
import { useShareYield } from '@/hooks/use-share-yield';
import { FigureText } from '@/components/ui/share-figure';
import { CardHeading } from '@/components/pools/my-pools-onboarding';
import { formatApyPercent } from '@/services/share-yield';

import { CARD_CONTENT_INSET, Card, CardCount } from '@/components/ui/card';
import { COMPACT_PHONE_MAX_WIDTH } from '@/services/header-nav';
import { BUTTON_HEIGHT } from '@/components/ui/action-card-styles';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useSupportedWalletConnection } from '@/hooks/use-supported-wallet-connection';


function PositionApy({ position }: { position: Position }) {
  const { yield: live, loading } = useShareYield({
    chainId: position.chainId,
    tokenAddress: position.shareAddress,
    enabled: !!position.yield,
  });
  if (!live && loading && !position.aprText) return <Skeleton width={52} className="h-[22px] min-[640px]:h-[24px]" accessibilityLabel="APY loading" />;
  const text = live ? `${formatApyPercent(live.netApyPercent)}%` : position.aprText ?? null;
  if (!text) return <Text className={`font-pp-sans-medium ${ledgerValueType} text-text-muted`} testID="position-apy">—</Text>;
  return (
    <View className="rounded-control border border-accent bg-accent-soft px-[8px] py-[2px]">
      <Text className="font-pp-sans-medium text-[13px] leading-[18px] text-accent" testID="position-apy">{text}</Text>
    </View>
  );
}

/** Yield earned: the coin figure in the accent, its dollars under it. */
function EarnedCell({ quantity, usd, align = 'right' }: { quantity: string; usd: string; align?: 'left' | 'right' }) {
  const side = align === 'right' ? 'items-end' : 'items-start';
  return <View className={`gap-[2px] ${side}`}>
    <Text className="font-pp-sans-medium text-[14px] leading-[20px] text-accent"><FigureText loadingWidth={56} text={quantity} /></Text>
    <Text className="font-pp-sans text-[12px] leading-[16px] text-text-secondary"><FigureText loadingWidth={40} text={usd} /></Text>
  </View>;
}

/** A row's dollar value as a number, for the allocation split ("$6,573.63" to 6573.63). */
function usdNumber(text: string): number {
  const n = Number(text.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

/** This row's share of the shown positions, as a small bar and a percent. */
function AllocationCell({ share }: { share: number }) {
  return <View className="flex-row items-center gap-[10px]">
    <View className="h-[4px] w-[64px] overflow-hidden rounded-pill bg-background-secondary">
      <View className="h-full rounded-pill bg-accent" style={/* nw-keep(measured-or-inset): bar width is the row's share. */ { width: `${Math.max(share * 100, share > 0 ? 3 : 0)}%` }} />
    </View>
    <Text className="w-[44px] text-right font-pp-sans text-[12px] leading-[16px] text-text-secondary">{share >= 0.001 ? `${(share * 100).toFixed(1)}%` : '<0.1%'}</Text>
  </View>;
}

type Position = {
  id: string;
  poolName: string;
  canonicalPoolSymbol?: string;
  chainName: string;
  /**
   * Chain the position lives on. Required for the pool link: omitting it made
   * getPoolDetailPath fall back to the DEFAULT chain, so a Sepolia holding
   * linked to /chains/ethereum/... — and the pool page pins the app to the
   * chain named in the URL, silently moving the user to mainnet.
   */
  chainId?: number;
  myValueToken: string;
  shareHint?: string | null;
  myValueUsd: string;
  /** Pending funds for this token, independent from its spendable balance. */
  pendingLabel?: string | null;
  pendingUsd?: string | null;
  earnedUsd?: string | null;
  /**
   * Yield earned on this position, pre-formatted with its unit (e.g.
   * "+12 USDC"). Rendered in its own neutral metric column — kept
   * separate from pendingLabel, which means "not yet spendable", the opposite
   * of earned.
   */
  earnedText?: string | null;
  earnedLoading?: boolean;
  /** Venue the yield comes from, e.g. "Aave v3". Small, muted, next to earned. */
  venueLabel?: string | null;
  /**
   * Fallback rate for this position, pre-formatted (e.g. "3.24%"): the page's
   * chain-level feed figure or the configured placeholder. The cell prefers the
   * row's own live on-chain rate (PositionApy) whenever it has one.
   */
  aprText?: string | null;
  /** A yield-share position with separate APY and earned metrics. */
  yield?: boolean;
  /** Share address of a yield row (matches the ASP feed to this vault). */
  shareAddress?: string;
  /** Exact note asset for actions when the headline is an underlying value. */
  actionSymbol?: string;
  /**
   * Ordinary relayer withdraw allowed for this row. A yield-share row uses
   * the same path and pays out actionSymbol, without router redemption.
   */
  withdrawEnabled?: boolean;
};

// Align every trailing column on the same right-edge interval. The Actions
// cell also fits its 152px menu without covering the balance.
const POSITION_COLUMN = 'w-[132px] items-end';
const ACTION_COLUMN = 'w-[152px] items-end';
const ALLOCATION_COLUMN = 'w-[124px]';
const HEADING = 'font-pp-sans-medium text-[11px] leading-[16px] tracking-[0.6px] text-text-muted';
const EMPTY_BODY = `items-center gap-[20px] ${CARD_CONTENT_INSET} py-[32px]`;
const POSITION_IDENTITY = 'min-w-0 flex-1';

type AllPositionsProps = {
  positionsCount?: number;
  refreshing?: boolean;
  locked?: boolean;
  isConnected?: boolean;
  hasPositions?: boolean;
  loading?: boolean;
  onDeposit?: () => void;
  positions?: Position[];
};

export function AllPositions({
  positionsCount = 0,
  refreshing = false,
  locked = false,
  isConnected = false,
  hasPositions = false,
  loading = false,
  onDeposit,
  positions = [],
}: AllPositionsProps) {
  const viewport = useWindowDimensions();
  const { width, ref, onLayout } = useMeasuredWidth(Math.min(viewport.width - 40, PAGE_CONTENT_MAX_WIDTH));
  // Measure the actual card: the same ledger can appear inside a split page.
  const compact = width < 896;
  // On phones the action shares the asset heading above the position figures.
  const narrow = width < 440 || viewport.width <= COMPACT_PHONE_MAX_WIDTH;
  const { connectWallet } = useSupportedWalletConnection();
  const { selectChain } = useChainRouter();
  const router = useRouter();

  const pendingRows = positions.flatMap(position => position.pendingLabel ? [{
    id: position.id, name: position.poolName, chain: position.chainName, chainId: position.chainId ?? 1,
    symbol: position.canonicalPoolSymbol ?? position.poolName, quantity: position.pendingLabel, usd: position.pendingUsd ?? '—',
    onPress: () => router.push(getPoolPath(position.actionSymbol ?? position.canonicalPoolSymbol ?? position.poolName, position.chainId) as Parameters<typeof router.push>[0]),
  }] : []);
  const heldPositions = positions.filter(position => position.withdrawEnabled || !position.pendingLabel);
  // Quick filters: one chain, and dust under $1 hidden. Local view state only.
  const [chainFilter, setChainFilter] = useState('All');
  const [hideDust, setHideDust] = useState(false);
  const chainNames = [...new Set(heldPositions.map(position => position.chainName))];
  const activeChain = chainNames.includes(chainFilter) ? chainFilter : 'All';
  const dustCount = heldPositions.filter(position => usdNumber(position.myValueUsd) < 1).length;
  const activePositions = heldPositions.filter(position => (activeChain === 'All' || position.chainName === activeChain)
    && !(hideDust && usdNumber(position.myValueUsd) < 1));
  const shownUsd = activePositions.reduce((sum, position) => sum + usdNumber(position.myValueUsd), 0);
  const handleConnectWallet = () => {
    connectWallet();
  };

  const handleDeposit = () => {
    onDeposit?.();
  };

  return (
    <Card noPadding testID="portfolio-positions" ref={ref} onLayout={onLayout}
      className="z-[1]"
      // nw-keep(forwarded-style-contract): row menus must escape the shared card clip.
      style={{ overflow: 'visible' }}>
      <View className={`flex-row flex-wrap items-center gap-[10px] ${CARD_CONTENT_INSET} pt-[20px] pb-[12px] min-[541px]:pb-[16px]`}>
        <CardHeading icon="layers-intersect" title="All positions" />
        {loading && !hasPositions ? <Skeleton testID="positions-loading" width={20} height={20} accessibilityLabel="Loading position count" /> : locked && !hasPositions ? null
          : <View className="rounded-pill border border-border bg-background-secondary px-[8px] py-[1px]"><CardCount>{positionsCount}</CardCount></View>}
        {hasPositions && (chainNames.length > 1 || dustCount > 0) && <View testID="position-filters" className="ml-auto flex-row flex-wrap items-center gap-[4px]">
          {chainNames.length > 1 && ['All', ...chainNames].map(name => <FilterPill key={name} label={name} selected={activeChain === name} onPress={() => setChainFilter(name)} />)}
          {dustCount > 0 && dustCount < heldPositions.length && <FilterPill label="Hide dust (<$1)" selected={hideDust} onPress={() => setHideDust(value => !value)} />}
        </View>}
      </View>
      {hasPositions ? <View className={`${CARD_CONTENT_INSET} pb-[16px]`}>
        <View className={compact ? '' : 'overflow-visible rounded-inner border border-border'}>
        {!compact && activePositions.length > 0 && <View testID="position-headings" className="flex-row items-center gap-[20px] rounded-t-inner border-b border-border bg-background-secondary px-[16px] py-[10px]">
          <View className={POSITION_IDENTITY}><Text className={HEADING}>ASSET</Text></View>
          <View className={ALLOCATION_COLUMN}><Text className={HEADING}>ALLOCATION</Text></View>
          <View className={POSITION_COLUMN}><Text className={HEADING}>APY</Text></View>
          <View className={POSITION_COLUMN}><Text className={HEADING}>YIELD EARNED</Text></View>
          <View className={POSITION_COLUMN}><Text className={HEADING}>BALANCE</Text></View>
          <View className={ACTION_COLUMN}><Text className={HEADING}>ACTION</Text></View>
        </View>}
        {activePositions.map(position => {
          const symbol = position.actionSymbol ?? position.canonicalPoolSymbol ?? position.poolName;
          const openPool = () => router.push(getPoolPath(symbol, position.chainId) as Parameters<typeof router.push>[0]);
          const getActions = () => {
            const chainId = position.chainId;
            const holdings = { ready: true, symbols: new Set([symbol.toUpperCase()]) };
            const chainType = chainId && getChainConfig(chainId)?.chainType;
            const sui = chainType === 'sui' ? getSuiTokenBySymbol(symbol) : undefined;
            const native = sui ? { ...sui, address: sui.typeArg }
              : chainType === 'stellar' ? stellarWidgetPools().find(pool => pool.chainId === chainId && pool.symbol === symbol) : undefined;
            return (['shield', 'send', 'withdraw', 'swap', 'request'] as const satisfies readonly HubAction[]).map(action => {
              const catalog = chainType === 'evm' && chainId ? hubTokenCatalog(action, chainId, holdings) : [];
              const token = native ?? catalog.find(t => t.symbol.toUpperCase() === symbol.toUpperCase())
                ?? (action === 'shield' ? catalog.find(t => t.symbol.toUpperCase() === displayTokenSymbol(symbol).toUpperCase()) : undefined);
              const spends = action === 'withdraw' || action === 'send' || action === 'swap';
              const disabled = !token || (spends && (refreshing || !position.withdrawEnabled))
                || (action === 'swap' && (!swapSurfaceEnabled() || !chainId || !intentSwapsEnabledForChain(chainId)));
              return { label: action[0].toUpperCase() + action.slice(1), disabled, onPress: async () => {
                if (disabled || !chainId || !token || await selectChain(chainId) !== 'committed') return;
                const id = registerPoolHubHandoff({ pathname: '/', chainId, selection: action === 'request'
                  ? { kind: 'request', address: token.address }
                  : { kind: 'pay', symbol: token.symbol, address: token.address, decimals: token.decimals,
                      name: token.symbol, external: false, amount: '' } });
                router.push(poolHubTabPath('/', action, id) as Parameters<typeof router.push>[0]);
              } };
            });
          };
          const earned = locked && !position.earnedText ? null : <View testID={position.earnedLoading ? "position-yield-earned-loading" : "position-yield-earned"}>
            <AssetValue loadingLabel="Loading yield earned" align={compact && !narrow ? 'left' : 'right'} quantity={position.earnedLoading ? '…' : position.earnedText ?? '—'} value={position.earnedLoading ? '…' : position.earnedUsd ?? '—'} />
          </View>;
          const actions = <PositionActions asset={position.poolName} chain={position.chainName} getActions={getActions} />;
          return <View key={position.id} className={`relative py-[10px] gap-[8px] min-[640px]:py-[12px] min-[640px]:gap-[12px] z-[1] ${compact ? '' : 'border-t border-border px-[16px] first:border-t-0'}`} testID="position-ledger-row">
            <View className="relative gap-[12px]">
              <Pressable onPress={openPool} accessibilityRole="button" accessibilityLabel={`Open ${position.poolName} pool on ${position.chainName}`} className={`absolute rounded-control interaction-surface ${compact ? '-inset-y-[8px] -left-[12px] -right-[12px]' : '-inset-y-[12px] -left-[16px] right-[172px]'}`} />
              <View pointerEvents="box-none" className={compact ? 'ledger-row-content flex-row flex-wrap items-start gap-[12px]' : 'ledger-row-content flex-row items-start gap-[20px]'}>
                <View className={POSITION_IDENTITY}>
                  <AssetIdentity symbol={position.canonicalPoolSymbol ?? position.poolName} name={position.poolName} chain={position.chainName} chainId={position.chainId ?? 1} />

                </View>
                {narrow && actions}
                {!compact && <>
                  <View className={ALLOCATION_COLUMN}><AllocationCell share={shownUsd > 0 ? usdNumber(position.myValueUsd) / shownUsd : 0} /></View>
                  <View className={POSITION_COLUMN}>{position.yield ? <PositionApy position={position} /> : <Text className="font-pp-sans text-[14px] leading-[20px] text-text-muted">—</Text>}</View>
                  <View className={POSITION_COLUMN}>{position.yield ? (locked && !position.earnedText ? null : <View testID={position.earnedLoading ? "position-yield-earned-loading" : "position-yield-earned"}><EarnedCell quantity={position.earnedLoading ? '…' : position.earnedText ?? '—'} usd={position.earnedLoading ? '…' : position.earnedUsd ?? '—'} /></View>) : <Text className="font-pp-sans text-[13px] leading-[18px] text-text-muted">No yield</Text>}</View>
                </>}
                {!narrow && <View className={compact ? 'min-w-[110px] shrink grow items-end' : POSITION_COLUMN}>
                  <AssetValue value={position.myValueUsd} quantity={position.myValueToken} />
                </View>}
                {!compact && <View className={ACTION_COLUMN}>{actions}</View>}

              </View>
            </View>
            {narrow && <View className="flex-row flex-wrap items-start gap-[12px] min-[390px]:gap-[16px] min-[541px]:gap-[8px]">
              <View className={width < 300 ? 'w-full' : 'min-w-0 flex-1'}>
                <MetricStack label="Balance"><AssetValue align="left" value={position.myValueUsd} quantity={position.myValueToken} /></MetricStack>
              </View>
              {position.yield && <>
                <View className="w-[48px] min-[541px]:w-auto min-[541px]:min-w-[44px] shrink-0"><MetricStack label="APY"><PositionApy position={position} /></MetricStack></View>
                <View className="ml-auto w-[37%] min-w-[110px] min-[541px]:w-auto shrink-0"><MetricStack label="Yield earned" align="end">{earned}</MetricStack></View>
              </>}
            </View>}
            {compact && !narrow && position.yield && <View pointerEvents="box-none" className="flex-row items-center gap-[12px]">
              <View className="min-w-0 flex-1">
                <Pressable accessible={false} tabIndex={-1} onPress={openPool} className="absolute inset-0 rounded-control interaction-surface" />
                <View pointerEvents="box-none" className="ledger-row-content">
                  <CompactMetricGrid columns={2}>
                    <MetricStack label="APY"><PositionApy position={position} /></MetricStack>
                    <MetricStack label="Yield earned">{earned}</MetricStack>
                  </CompactMetricGrid>
                </View>
              </View>
              {actions}
            </View>}
            {compact && !narrow && !position.yield && <View className="flex-row justify-end">{actions}</View>}
          </View>;
        })}
        </View>
        <PendingHoldings rows={pendingRows} testID="portfolio-pending-summary" />
      </View> : loading ? (
        <SkeletonGroup label="Loading positions" className={EMPTY_BODY}>
          <View className="h-[24px] justify-center"><Skeleton width={104} height={16} /></View>
          <View className={`justify-center ${BUTTON_HEIGHT}`}><Skeleton width={80} height={16} /></View>
        </SkeletonGroup>
      ) : locked ? (
        <View className={`${CARD_CONTENT_INSET} py-[16px]`}>
          <Text className="font-pp-sans text-[13px] leading-[20px] text-center text-text-secondary">Sign in to view your positions.</Text>
        </View>
      ) : <View className={EMPTY_BODY}>
        <Text className="font-pp-sans text-[16px] leading-[24px] text-center text-text-secondary">{EMPTY_STATE_COPY.assets}</Text>
        <ActionButton onPress={isConnected ? handleDeposit : handleConnectWallet}>{isConnected ? 'Shield assets' : 'Connect wallet'}</ActionButton>
      </View>}
    </Card>
  );
}

function FilterPill({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}
    className={`rounded-control border px-[10px] py-[4px] interaction-surface ${selected ? 'border-border bg-control-surface' : 'border-transparent'}`}>
    <Text className={`font-pp-sans-medium text-[13px] leading-[18px] ${selected ? 'text-text' : 'text-text-secondary'}`}>{label}</Text>
  </Pressable>;
}
