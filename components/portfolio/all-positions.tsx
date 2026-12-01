import { useMeasuredWidth } from '@/hooks/use-measured-width';
import { EMPTY_STATE_COPY } from '@/constants/empty-state-copy';
import { PAGE_CONTENT_MAX_WIDTH } from '@/services/page-layout';
import { ActionButton } from '@/components/ui/action-controls';
import { PendingHoldings } from '@/components/ui/pending-holdings';
import { ledgerValueType, AssetIdentity, AssetValue, CompactMetricGrid, MetricLabel, MetricStack } from '@/components/ui/asset-ledger';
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
import { useWindowDimensions, View, Text, Pressable } from 'react-native';

import { useRouter } from 'expo-router';
import { useShareYield } from '@/hooks/use-share-yield';
import { formatApyPercent } from '@/services/share-yield';

import { CARD_CONTENT_INSET, Card, CardTitle, CardCount } from '@/components/ui/card';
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
  return (
    <Text
      className={`font-pp-sans-medium ${ledgerValueType} ${text ? 'text-text' : 'text-text-muted'}`}
      testID="position-apy"
    >
      {text}
    </Text>
  );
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
const POSITION_COLUMN = 'w-[152px] items-end';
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
  const activePositions = positions.filter(position => position.withdrawEnabled || !position.pendingLabel);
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
      <View className={`flex-row items-center gap-[10px] ${CARD_CONTENT_INSET} pt-[20px] pb-[2px] min-[541px]:pb-[16px]`}>
        <CardTitle>All positions</CardTitle>{loading && !hasPositions ? <Skeleton testID="positions-loading" width={20} height={20} accessibilityLabel="Loading position count" /> : locked && !hasPositions ? null : <CardCount>{positionsCount}</CardCount>}
      </View>
      {hasPositions ? <View className={`${CARD_CONTENT_INSET} pb-[16px]`}>
        {!compact && activePositions.length > 0 && <View testID="position-headings" className="flex-row items-start gap-[20px]">
          <View className={POSITION_IDENTITY}><MetricLabel>Asset</MetricLabel></View>
          <View className={POSITION_COLUMN}><MetricLabel>APY</MetricLabel></View>
          <View className={POSITION_COLUMN}><MetricLabel>Yield earned</MetricLabel></View>
          <View className={POSITION_COLUMN}><MetricLabel>Balance</MetricLabel></View>
          <View className={POSITION_COLUMN} />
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
          return <View key={position.id} className={`relative py-[10px] gap-[8px] min-[640px]:py-[12px] min-[640px]:gap-[12px] z-[1]`} testID="position-ledger-row">
            <View className="relative gap-[12px]">
              <Pressable onPress={openPool} accessibilityRole="button" accessibilityLabel={`Open ${position.poolName} pool on ${position.chainName}`} className={`absolute -inset-y-[8px] -left-[12px] rounded-control interaction-surface ${compact ? '-right-[12px]' : 'right-[160px]'}`} />
              <View pointerEvents="box-none" className={compact ? 'ledger-row-content flex-row flex-wrap items-start gap-[12px]' : 'ledger-row-content flex-row items-start gap-[20px]'}>
                <View className={POSITION_IDENTITY}>
                  <AssetIdentity symbol={position.canonicalPoolSymbol ?? position.poolName} name={position.poolName} chain={position.chainName} chainId={position.chainId ?? 1} />

                </View>
                {narrow && actions}
                {!compact && <>
                  <View className={POSITION_COLUMN}>{position.yield && <PositionApy position={position} />}</View>
                  <View className={POSITION_COLUMN}>{position.yield && earned}</View>
                </>}
                {!narrow && <View className={compact ? 'min-w-[110px] shrink grow items-end' : POSITION_COLUMN}>
                  <AssetValue value={position.myValueUsd} quantity={position.myValueToken} />
                </View>}
                {!compact && <View className={POSITION_COLUMN}>{actions}</View>}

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
