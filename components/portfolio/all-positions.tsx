import { compactPhoneLayout } from '@/services/header-nav';
import { memo, useState } from 'react';
import { LedgerColumnFilter, type FilterColumn } from '@/components/ui/ledger-column-filter';
import { useMeasuredWidth } from '@/hooks/use-measured-width';
import { LedgerHeader, LedgerHeadingCell } from '@/components/ui/ledger-header';
import { PAGE_CONTENT_MAX_WIDTH } from '@/services/page-layout';
import { AllocationBar, type AllocationAsset } from '@/components/ui/asset-breakdown';
import { PendingHoldings } from '@/components/ui/pending-holdings';
import { LedgerPlaceholder, AssetIdentity, AssetValue, CompactMetricGrid, MetricStack } from '@/components/ui/asset-ledger';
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
import { getKnownTokenMetadata } from '@/config/tokens';
import { getConfiguredYieldDeploymentForAsset } from '@/config/yield';
import { resolveDepositPayAsset, shieldPoolForPayToken } from '@/services/shield-pools';
import { getChainConfig } from '@/config/chains';
import { getSuiTokenBySymbol } from '@/config/sui-tokens';
import { stellarWidgetPools } from '@/services/stellar-widget-pool';
import { PositionActions } from './position-actions';
import { useChainRouter } from '@/hooks/use-chain-router';
import { registerPoolHubHandoff, poolHubTabPath } from '@/services/pool-hub-handoff';
import { getPoolPath } from '@/config/pool-paths';
import { Platform, useWindowDimensions, View, Pressable } from 'react-native';

import { useRouter, type Href } from 'expo-router';
import { useShareYield } from '@/hooks/use-share-yield';

import { LedgerMessage, AccountEmptyRow } from '@/components/ui/account-empty-row';
import { DisconnectedAccountRow, useStartShielding } from '@/components/pools/my-pools-onboarding';
import { formatApyPercent } from '@/services/share-yield';

import { CardHeading, CARD_CONTENT_INSET, Card, CardCount, LedgerHeadingRow } from '@/components/ui/card';
import { BUTTON_HEIGHT } from '@/components/ui/action-card-styles';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';


function PositionApy({ position, align }: { position: Position; align?: 'left' | 'right' }) {
  const { yield: live, loading } = useShareYield({
    chainId: position.chainId,
    tokenAddress: position.shareAddress,
    enabled: !!position.yield && !!position.shareAddress,
  });
  if (!live && loading && !position.aprText) return <Skeleton width={52} className="h-[22px] min-[640px]:h-[24px]" accessibilityLabel="APY loading" />;
  const text = live ? `${formatApyPercent(live.netApyPercent)}%` : position.aprText ?? null;
  return text ? <AssetValue dense align={align} value={text} /> : <LedgerPlaceholder />;
}

export type Position = {
  allocation?: AllocationAsset;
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
  tokenAddress?: string;
  /** Exact note asset for actions when the headline is an underlying value. */
  actionSymbol?: string;
  /**
   * Ordinary relayer withdraw allowed for this row. A yield-share row uses
   * the same path and pays out actionSymbol, without router redemption.
   */
  withdrawEnabled?: boolean;
};

// Align every trailing column on the same right-edge interval. The row menu
// is a single icon button, so its column only needs the button's width.
const EARNED_COLUMN = 'min-w-[122px] flex-[1.02] items-end';
const BALANCE_COLUMN = 'min-w-[132px] flex-[1.1] items-end';
const ACTION_COLUMN = 'ml-[4px] w-[32px] items-end';
const ALL_NETWORKS = 'All networks';
const ALLOCATION_COLUMN = 'min-w-[142px] flex-[1.45]';
const APY_COLUMN = 'min-w-[56px] flex-[0.5] items-end';
const EMPTY_BODY = `items-center gap-[20px] ${CARD_CONTENT_INSET} py-[32px]`;
const POSITION_IDENTITY = 'min-w-0 flex-[1.4]';

type AllPositionsProps = {
  firstDeposit: boolean;
  positionsCount?: number;
  refreshing?: boolean;
  locked?: boolean;
  isConnected?: boolean;
  hasPositions?: boolean;
  loading?: boolean;
  onDeposit?: () => void;
  positions?: Position[];
};

/** Summary and row actions share the destination form's eligibility and asset resolution. */
export function usePortfolioAction() {
  const { selectChain, activeChainId } = useChainRouter();
  const router = useRouter();
  return (position: Position | undefined, action: HubAction, refreshing: boolean) => {
    const chainId = position?.chainId ?? activeChainId;
    const symbol = position?.actionSymbol ?? position?.canonicalPoolSymbol ?? position?.poolName ?? '';
    const chainType = getChainConfig(chainId)?.chainType;
    const sui = chainType === 'sui' ? getSuiTokenBySymbol(symbol) : undefined;
    const catalog = chainType === 'evm' && position
      ? hubTokenCatalog(action, chainId, { ready: true, symbols: new Set([symbol.toUpperCase()]) }) : [];
    const held = position?.tokenAddress && chainType === 'evm' ? getKnownTokenMetadata(position.tokenAddress, chainId) : undefined;
    const wanted = held && action === 'shield'
      ? resolveDepositPayAsset(held, chainId, getConfiguredYieldDeploymentForAsset, getKnownTokenMetadata)
      : held;
    const token = sui ? { ...sui, address: sui.typeArg } : chainType === 'stellar'
      ? stellarWidgetPools().find(pool => pool.chainId === chainId && pool.symbol === symbol)
      : position?.tokenAddress ? catalog.find(t => wanted && t.address.toLowerCase() === wanted.address.toLowerCase())
      : catalog.find(t => t.symbol.toUpperCase() === symbol.toUpperCase())
        ?? (action === 'shield' ? catalog.find(t => t.symbol.toUpperCase() === displayTokenSymbol(symbol).toUpperCase()) : undefined);
    const spends = action === 'withdraw' || action === 'send' || action === 'swap';
    const wrongDepositPool = action === 'shield' && held && token
      && shieldPoolForPayToken(chainId, token.symbol)?.address.toLowerCase() !== held.address.toLowerCase();
    const disabled = !!position && (!token || wrongDepositPool || (spends && (refreshing || !position.withdrawEnabled)))
      || (action === 'swap' && (!swapSurfaceEnabled() || !intentSwapsEnabledForChain(chainId)));
    return { label: action[0].toUpperCase() + action.slice(1), disabled, onPress: async () => {
      if (disabled || (position && await selectChain(chainId) !== 'committed')) return;
      const id = registerPoolHubHandoff({ pathname: '/', chainId, selection: !token ? { kind: 'current', focusAction: action }
        : action === 'request' ? { kind: 'request', address: token.address, focusAction: action }
        : { kind: 'pay', symbol: token.symbol, address: token.address, decimals: token.decimals,
            name: token.symbol, external: false, amount: '', focusAction: action } });
      const href = poolHubTabPath('/', action, id) as Href;
      if (Platform.OS === 'web') router.navigate(href, { dangerouslySingular: true });
      else router.dismissTo(href);
    } };
  };
}

// Switching a filter only changes row visibility. Keep the asset controls and APY subscriptions mounted.
const PositionRow = memo(function PositionRow({ position, phone, compact, locked, refreshing }: {
  position: Position; phone: boolean; compact: boolean; locked: boolean; refreshing: boolean;
}) {
  const router = useRouter();
  const positionAction = usePortfolioAction();
  const symbol = position.actionSymbol ?? position.canonicalPoolSymbol ?? position.poolName;
  const openPool = () => router.push(getPoolPath(symbol, position.chainId) as Parameters<typeof router.push>[0]);
  const getActions = () => (['shield', 'send', 'withdraw', 'swap', 'request'] as const)
    .map(action => positionAction(position, action, refreshing));
  const allocation = position.allocation ? <AllocationBar position assets={[position.allocation]} /> : <LedgerPlaceholder />;
  const earned = locked && !position.earnedText ? null : <View testID={position.earnedLoading ? "position-yield-earned-loading" : "position-yield-earned"}>
    <AssetValue dense loadingLabel="Loading yield earned" align={compact ? 'left' : 'right'} quantity={position.earnedLoading ? '…' : position.earnedText ?? '—'} value={position.earnedLoading ? '…' : position.earnedUsd ?? '—'} />
  </View>;
  const actions = <PositionActions asset={position.poolName} chain={position.chainName} getActions={getActions} />;
  return <View className={`relative py-[10px] gap-[8px] max-[540px]:py-[14px] max-[540px]:gap-[12px] min-[640px]:py-[12px] min-[640px]:gap-[12px] z-[1]`} testID="position-ledger-row">
    <View className="relative gap-[12px]">
      <Pressable onPress={openPool} accessibilityRole="button" accessibilityLabel={`Open ${position.poolName} pool on ${position.chainName}`} className={`absolute rounded-control interaction-surface ${compact ? '-inset-y-[8px] -left-[12px] -right-[12px]' : '-inset-y-[12px] -left-[16px] right-[40px]'}`} />
      <View pointerEvents="box-none" className={compact ? 'ledger-row-content flex-row flex-wrap items-start gap-[12px]' : 'ledger-row-content flex-row items-start gap-[16px]'}>
        <View className={POSITION_IDENTITY}>
          <AssetIdentity dense symbol={position.canonicalPoolSymbol ?? position.poolName} name={position.poolName} chain={position.chainName} chainId={position.chainId ?? 1} />

        </View>
        {compact && actions}
        {!compact && <>
          <View className={ALLOCATION_COLUMN}>{allocation}</View>
          <View className={APY_COLUMN}>{position.yield ? <PositionApy position={position} /> : <LedgerPlaceholder />}</View>
          <View className={EARNED_COLUMN}>{position.yield ? earned : <LedgerPlaceholder />}</View>
        </>}
        {!compact && <View className={BALANCE_COLUMN}>
          <AssetValue dense value={position.myValueUsd} quantity={position.myValueToken} />
        </View>}
        {!compact && <View className={ACTION_COLUMN}>{actions}</View>}

      </View>
    </View>
    {compact && <CompactMetricGrid columns={2}>
      <MetricStack label="Balance"><AssetValue dense align="left" value={position.myValueUsd} quantity={position.myValueToken} /></MetricStack>
      <MetricStack label="Allocation">{allocation}</MetricStack>
      {position.yield && <MetricStack label="APY"><PositionApy align={phone ? 'left' : 'right'} position={position} /></MetricStack>}
      {position.yield && <MetricStack label="Yield earned">{earned}</MetricStack>}
    </CompactMetricGrid>}
  </View>;
});

function positionChainKey(position: Position) {
  return position.chainId ?? position.chainName;
}

export function AllPositions({
  firstDeposit,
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
  const router = useRouter();

  const chains = new Map(positions.map(position => [positionChainKey(position), position.chainName]));
  // Empty selection means every network. A dropdown keeps the heading one line long however many chains hold funds.
  const [picked, setPicked] = useState<readonly (number | string)[]>([]);
  const [filterOpen, setFilterOpen] = useState<string | null>(null);
  const phone = compactPhoneLayout(viewport.width);
  const showFilter = !phone && hasPositions && !locked && chains.size > 1;
  const selected = showFilter ? picked.filter(key => chains.has(key)) : [];
  if (selected.length !== picked.length) setPicked(selected);
  const shown = (position: Position) => selected.length === 0 || selected.includes(positionChainKey(position));
  const filtered = positions.filter(shown);
  const chainKeyByName = new Map([...chains.entries()].map(([key, name]) => [name, key]));
  const networkFilter: FilterColumn = {
    label: 'Networks', active: selected.length > 0,
    groups: [{
      label: 'Networks', value: '', options: [ALL_NETWORKS, ...chains.values()],
      selected: selected.length === 0 ? [ALL_NETWORKS] : selected.map(key => chains.get(key) ?? String(key)),
      onChange: (name: string) => {
        const key = chainKeyByName.get(name);
        if (key === undefined) return setPicked([]);
        const next = selected.includes(key) ? selected.filter(item => item !== key) : [...selected, key];
        setPicked(next.length === chains.size ? [] : next);
      },
    }],
  };
  const pendingRows = filtered.flatMap(position => position.pendingLabel ? [{
    id: position.id, name: position.poolName, chain: position.chainName, chainId: position.chainId ?? 1,
    symbol: position.canonicalPoolSymbol ?? position.poolName, quantity: position.pendingLabel, usd: position.pendingUsd ?? '—',
    onPress: () => router.push(getPoolPath(position.actionSymbol ?? position.canonicalPoolSymbol ?? position.poolName, position.chainId) as Parameters<typeof router.push>[0]),
  }] : []);
  const heldPositions = positions.filter(position => position.withdrawEnabled || !position.pendingLabel);
  const startShielding = useStartShielding();
  return (
    <Card noPadding testID="portfolio-positions" ref={ref} onLayout={onLayout}
      className="z-[1]"
      overflowVisible>
      <View className={CARD_CONTENT_INSET}><LedgerHeadingRow><View className="flex-row items-center gap-[10px]">
        <CardHeading title="All positions" />
        {loading && !hasPositions ? <Skeleton testID="positions-loading" width={20} height={20} accessibilityLabel="Loading position count" /> : (locked || firstDeposit) && !hasPositions ? null
          : <CardCount>{selected.length === 0 ? positionsCount : filtered.length}</CardCount>}
      </View>
      {showFilter && <View testID="positions-network-filter" className={`ml-auto ${filterOpen ? 'z-[99999]' : 'z-[1]'}`}>
        <LedgerColumnFilter column={networkFilter} open={filterOpen === networkFilter.label} onOpen={setFilterOpen}
          alignEnd alignLabelEnd width={width} />
      </View>}
      </LedgerHeadingRow></View>
      {(!hasPositions || (!compact && heldPositions.some(shown))) &&
        <View className={CARD_CONTENT_INSET}>
          <LedgerHeader testID="position-headings" className="-mx-[12px] gap-[16px]">
            {(compact ? [[POSITION_IDENTITY, 'Asset'], [ACTION_COLUMN, '']] :
              [[POSITION_IDENTITY, 'Asset'], [ALLOCATION_COLUMN, 'Allocation'], [APY_COLUMN, 'APY'],
               [EARNED_COLUMN, 'Yield earned'], [BALANCE_COLUMN, 'Balance'], [ACTION_COLUMN, '']]).map(([slot, label]) =>
              <LedgerHeadingCell key={label || 'actions'} label={label} className={slot} />)}
          </LedgerHeader>
        </View>}
      {hasPositions ? <View className={`${CARD_CONTENT_INSET} pb-[16px]`}>
        {heldPositions.map(position =>
          <View key={position.id} className={shown(position) ? undefined : 'hidden'}>
            <PositionRow phone={phone} position={position} compact={compact} locked={locked} refreshing={refreshing} />
          </View>
        )}
        <PendingHoldings rows={pendingRows} testID="portfolio-pending-summary" />
      </View> : loading ? (
        <SkeletonGroup label="Loading positions" className={EMPTY_BODY}>
          <View className="h-[24px] justify-center"><Skeleton width={104} height={16} /></View>
          <View className={`justify-center ${BUTTON_HEIGHT}`}><Skeleton width={80} height={16} /></View>
        </SkeletonGroup>
      ) : <View className={`${CARD_CONTENT_INSET} pb-[16px]`}>
        {!isConnected ? <DisconnectedAccountRow description="Connect your wallet to see your shielded assets." testID="portfolio-empty-state" actionID="portfolio-empty-action" /> : locked ? <LedgerMessage>Your positions will appear after sign-in.</LedgerMessage> :
        <AccountEmptyRow layout="text" icon="shield"
          title={firstDeposit ? 'No deposits yet' : 'No open positions'}
          description={firstDeposit ? 'Your first shielded asset will appear here.' : 'Shielded assets with a balance appear here.'}
          action={firstDeposit ? 'Start shielding' : 'Shield assets'}
          onPress={firstDeposit ? startShielding : () => onDeposit?.()}
          primary={!firstDeposit} testID="portfolio-empty-state" actionID="portfolio-empty-action" />}
      </View>}
    </Card>
  );
}
