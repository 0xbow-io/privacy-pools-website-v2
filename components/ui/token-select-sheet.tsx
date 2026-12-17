import { Modal } from '@/components/ui/modal';
import { NetworkFilter } from './network-filter';
import { FigureText, InlineFigureSkeleton } from '@/components/ui/share-figure';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { SearchField } from '@/components/ui/form-controls';
import { PickerRow, PickerSheetFrame, PICKER_ROW_INSET as TOKEN_ROW_INSET, pickerRowClass } from './picker-sheet-frame';
import { SelectorTrigger } from '@/components/ui/selector-trigger';
import { MenuOption, MenuSurface, optionLabelColor } from '@/components/ui/menu-controls';
import { AppIcon } from '@/components/ui/app-icon';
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
import { useBalanceDisplay } from '@/hooks/use-balance-display';
import { poolDisplayLabel } from '@/config/pool-paths';
import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useAccount, useConfig, useReadContract, useReadContracts } from 'wagmi';
import { getBalance } from 'wagmi/actions';
import { erc20Abi, formatUnits } from 'viem';
import type { Address as ViemAddress } from 'viem';
import { useCurrentAccount, useSuiClientQuery } from '@mysten/dapp-kit';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { ChainLogo, chainLogoChainFor } from '@/components/ui/chain-logo';
import { TokenNetworkIcon } from '@/components/ui/token-network-icon';
import { COMING_SOON_ASSET_SUBTITLE, displayTokenSymbol, isShareSymbol, LEGACY_ASSET_SUBTITLE, shareSubtitle, wrapsIntoShareSubtitle } from '@/services/share-display';
import { getKnownTokenMetadata , formatTokenBalance } from '@/config/tokens';
import { DEPOSITS_PAUSED_SUBTITLE, getConfiguredDepositRouteForPayToken } from '@/config/yield';
import { useShareYield } from '@/hooks/use-share-yield';
import { formatApyPercent } from '@/services/share-yield';
import { getChainConfig, supportedChainIds } from '@/config/chains';
import { holdingsChainName } from '@/services/wallet-tokens';
import { usePools } from '@/components/pools-provider';
import { intentSwapsEnabledForChain } from '@/config/intent-swaps';
import { useAllChainsPriceMap } from '@/hooks/use-all-chains-price-map';
import { priceFromMap } from '@/services/price-map-merge';
import { useBackHandler } from '@/hooks/use-back-handler';
import { isListedTokenAddressOnChain } from '@/services/token-sheet-address';
import { localizeFigures } from '@/services/number-locale';

/**
 * Full-screen (narrow) / centered-card (desktop) token picker, Uniswap-shaped:
 * search, paste-any-address, and the balance each row is ABOUT — the wallet's
 * inventory when paying in, the shielded holding when spending out
 * (`balanceMode`). With no chain selected the list spans chains and every row
 * states its own.
 *
 * EVERY figure here is real — nothing is fabricated, and a value we cannot
 * source is omitted rather than shown as a zero:
 *   - pool support      → the `tokens` prop, i.e. the caller's per-chain asset
 *                         config (deposit modal `availableTokens`).
 *   - swap route        → `intentSwapsEnabledForChain` (config/intent-swaps.ts,
 *                         flag + deployed RelaySwaps processor, fails closed) —
 *                         gates whether a non-pool asset is selectable at all.
 *   - native balance    → wagmi `getBalance`, once per chain a native row lives on.
 *   - ERC-20 balances   → wagmi `useReadContracts` multicall of `balanceOf`
 *                         (same pattern as components/pools-provider.tsx).
 *   - Sui balance       → dapp-kit `useSuiClientQuery('getBalance')` (same call
 *                         the deposit modal and the action hub make). Native
 *                         SUI only — see the note at `suiBalanceData` below.
 *   - USD prices        → services/price-service `getAllPrices()`, i.e. the ASP
 *                         `/global/public/token-prices` feed (+ the existing
 *                         Alchemy fallback for testnet zeros). Used only to
 *                         order wallet rows and show their USD value. Unknown
 *                         prices are omitted; shielded mode shows private holdings.
 *   - shielded balance  → components/pools-provider `myPools`, the same source
 *                         every other surface reads, so the sheet cannot
 *                         disagree with the form behind it.
 *   - pasted address    → on-chain `symbol`/`name`/`decimals` via
 *                         `useReadContracts` + `erc20Abi`.
 *
 * Selection contract: `onSelectToken` only ever fires with an entry of the
 * `tokens` prop (matched by address), so a token the pool does not accept can
 * never reach the caller's money path. Non-pool tokens are shown for
 * transparency (with their route) but are not selectable.
 */

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

/**
 * The one subtitle that outranks every other: a pool that cannot be deposited
 * into yet must say so, not describe the yield it will one day earn.
 */
function comingSoonSubtitle(row: { comingSoon: boolean; depositPaused?: boolean }): string | null {
  if (!row.comingSoon) return null;
  return row.depositPaused ? DEPOSITS_PAUSED_SUBTITLE : COMING_SOON_ASSET_SUBTITLE;
}

export interface TokenSelectSheetToken {
  symbol: string;
  address: string;
  decimals: number;
  isNative?: boolean;
  /** Human name shown under the symbol (e.g. "USD Coin"). */
  name?: string;
  /** Remote logo for a token without hand-drawn artwork (see TokenNetworkIcon). */
  logoUrl?: string;
  /**
   * Chain this entry belongs to. Required when the caller lists tokens from
   * SEVERAL chains at once (no network selected — "all chains"); with a single
   * network selected it defaults to the sheet's `chainId`.
   */
  chainId?: number;
  /**
   * Unknown or scam-shaped (services/token-spam-filter): hidden behind an
   * explicit reveal at the end of the list instead of being dropped, so a false
   * positive is never a dead end.
   */
  suspicious?: boolean;
  /**
   * The caller's own reading of the wallet balance (Alchemy's, for wallet
   * rows). Shown for SUSPICIOUS rows until the reveal is opened and their
   * on-chain read lands: an airdrop wallet holds hundreds of them, so they are
   * not read while hidden.
   */
  walletBalance?: number;
  /**
   * The pool for this asset has not opened yet (config `depositComingSoon`,
   * mainnet ETH). Listed but NOT selectable, with an "Available soon" line:
   * dropping the row instead would answer "we do not support ETH", which is
   * not what is true.
   */
  comingSoon?: boolean;
  /** With `comingSoon`: vault deposits are paused, so the line says that instead. */
  depositPaused?: boolean;
  /**
   * A pool asset on its chain (the caller's catalog row), as opposed to a
   * token the wallet happens to hold. With `hideZeroBalances` the pay sheet
   * lists the wallet's holdings first and then every pool asset it does not
   * hold, so the picker always answers "what can I shield here" even from an
   * empty or disconnected wallet (Mike, 2026-09-18).
   */
  poolAsset?: boolean;
  /**
   * A holding on a chain with no pool in this build (DEV-521). Listed with
   * the caller's `walletBalance` / `walletUsdValue` (the app-wide wallet
   * poll), never read on-chain from here, and not selectable: this line says
   * why instead.
   */
  unavailableReason?: string;
  /** USD value of `walletBalance`, for rows the sheet has no price for. */
  walletUsdValue?: number;
}

export interface TokenSelectSheetNetwork {
  id: number;
  name: string;
  /** Listed but not pickable here, with the short reason shown in the chip. */
  unavailableReason?: string;
}

const pickerUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

type TokenRow = {
  key: string;
  symbol: string;
  name?: string;
  logoUrl?: string;
  address: string;
  decimals: number;
  isNative: boolean;
  /** Chain this row's asset lives on (an all-chains list spans several). */
  chainId: number;
  /** Unknown / scam-shaped — revealed only on request. */
  suspicious: boolean;
  /** Pool not open yet — shown, never selectable. */
  comingSoon: boolean;
  /** Vault deposits paused (with `comingSoon`). */
  depositPaused: boolean;
  /** Not selectable here, with the reason (see TokenSelectSheetToken). */
  unavailableReason?: string;
  /** undefined = not readable (no wallet / failed read) — never shown as 0. */
  balance?: number;
  /** undefined = no real price available — never fabricated. */
  usdValue?: number;
  /**
   * Already-shielded balance for this asset, preformatted. undefined when the
   * asset has none (or the pools data has not resolved) — never a fake 0.
   */
  privateBalance?: string;
  /** Directly depositable on the active chain (present in the pool config). */
  poolSupported: boolean;
  /** Resolved from a pasted address rather than the configured list. */
  custom: boolean;
  /** Catalog pool asset (see TokenSelectSheetToken.poolAsset). */
  poolAsset: boolean;
  /**
   * Which group of the pay sheet the row renders in: what the wallet holds,
   * or the pools it could shield into. Unset when the sheet is not grouped.
   */
  section?: 'wallet' | 'pools';
};

/**
 * The yield line under a share, or under the asset that wraps into one: the
 * LIVE net rate when the on-chain read has answered ("1.17% Aave yield"), the
 * caller's wording until then or when the read fails (Mike, 2026-09-18: the
 * picker said "Earns Aave yield" while the card beside it knew the figure).
 * A component, not a helper, because the read is a hook and the rows are a
 * list.
 */
function ShareYieldSubtitle({ chainId, shareAddress, fallback, suffix }: {
  chainId: number;
  shareAddress: string | undefined;
  fallback: string;
  suffix: string;
}) {
  const { yield: live } = useShareYield({ chainId, tokenAddress: shareAddress });
  return (
    <Text className="font-pp-regular text-[12px] text-text-secondary" numberOfLines={1}>
      {(live ? `${formatApyPercent(live.netApyPercent)}% Aave yield` : fallback) + suffix}
    </Text>
  );
}


export function TokenSelectSheet({
  inModal = false,
  tokens,
  networks,
  selectedAddress,
  selectedChainId,
  activeNetworkId: initialNetworkId,
  multiNetworkFilter = false,
  chainId,
  isSui,
  onSelectToken,
  onSelectNetwork,
  onClose,
  title = 'Select a token',
  balanceMode = 'none',
  allowCustomSelection = false,
  hideZeroBalances = false,
}: {
  /** Open over another dialog and keep Escape and native back on the picker. */
  inModal?: boolean;
  /** Assets the pool accepts on the ACTIVE chain (caller's config). */
  tokens: TokenSelectSheetToken[];
  networks: TokenSelectSheetNetwork[];
  /** Address / Move coin type of the current selection. */
  selectedAddress: string;
  /**
   * Chain the current selection lives on. Needed because an address alone is
   * ambiguous across chains (every EVM native asset shares one sentinel), so
   * without it the check mark landed on the acting chain's row instead of the
   * selected one.
   */
  selectedChainId?: number;
  /** Selected network, or null for "all chains" (every listed token shows). */
  activeNetworkId: number | null;
  multiNetworkFilter?: boolean;
  /** EVM chain id used for on-chain reads + the swap-route gate. */
  chainId: number;
  isSui: boolean;
  onSelectToken: (token: TokenSelectSheetToken) => void;
  /** null clears the network filter (tapping the active chip again). */
  onSelectNetwork: (networkId: number | null) => void;
  onClose: () => void;
  title?: string;
  /**
   * Which balance the rows are ABOUT. 'wallet' (deposit/shield: what you can
   * pay with, wallet balance as the figure) or 'shielded' (withdraw/send/swap:
   * what you can SPEND from the pool — wallet balances are irrelevant there
   * and were confusing next to the private figure).
   */
  /**
   * Which figure the sheet is about. 'wallet' ranks by USD and offers pasted
   * custom tokens; 'shielded' ranks by what is already in the pool; 'none' is
   * for a list where the viewer's own holdings are irrelevant to the choice
   * (a payment request: the PAYER fulfils it, so the creator's balance says
   * nothing about whether the asset can be requested).
   *
   * Defaults to 'none' because 'wallet' reads the connected wallet's balances
   * when the sheet opens. On a withdraw or send, that read tells the RPC
   * provider which public wallet is about to exit privately. Only a picker
   * that pays FROM the wallet (a deposit) opts in.
   */
  balanceMode?: 'wallet' | 'shielded' | 'none';
  /**
   * Whether a PASTED (non-catalog) row may be OFFERED and selected.
   *
   * Default false, and it has to be. This used to be keyed off wallet mode as
   * well, and since `balanceMode` defaulted to 'wallet' that made pasted rows
   * clickable in every destination picker - the swap-output picker, the Shield
   * destination pool sheet, Transfer "Receive as" - not just the pay sheet it
   * was meant for. Those callbacks mostly fail closed, but "mostly" is not a
   * safety property: the pool picker in particular could turn a spoofed symbol
   * into the canonical same-symbol pool.
   *
   * The default is what protects those pickers, so this flag is now the ONLY
   * gate and every one of them is unchanged by that. Only a caller that can
   * genuinely adopt an arbitrary token opts in, which means one that will do
   * something sensible with a token it has never heard of. Withdraw's "Receive
   * as" qualifies: LiFi routes to any ERC-20 and hands it to the wallet, and
   * an address that routes nowhere fails as a missing route rather than as a
   * token mistaken for one of ours.
   */
  allowCustomSelection?: boolean;
  /**
   * Group the list by what the wallet holds. For the token you are SPENDING
   * (the Shield pay picker): the holdings come first, since they are the
   * deposits that can be funded today (Pat, 2026-09-04, on a list where five
   * of eight rows read 0.00), and the pool assets the wallet does NOT hold
   * follow under their own heading rather than vanishing (Mike, 2026-09-18:
   * the picker must still say what can be shielded here). A wallet-fed row
   * that is not a pool asset and holds nothing is dropped. Destination
   * pickers must NOT set this - what you receive has no reason to be
   * something you already hold.
   *
   * An `undefined` balance means one of two things, and they are treated
   * differently (Pat, 2026-09-05):
   *   - the wallet reads are still IN FLIGHT: the row is WITHHELD, because
   *     keeping it painted the whole catalog for a beat and then collapsed it
   *     to the funded rows - the flash this exists to remove;
   *   - the reads have LANDED and this one is unknown (a chain whose read
   *     failed): the row is KEPT without a numeric balance, because "unknown" is honest
   *     while a fake 0 would hide real money.
   * The current selection always stays, so the sheet always shows what it is
   * selecting. Sui and a disconnected wallet never reach the withheld path
   * (no EVM read is in flight). 'wallet' mode only.
   */
  hideZeroBalances?: boolean;
}) {
  // Android back closes the picker instead of leaving the app.
  const [selectedNetworks, setSelectedNetworks] = useState<number[]>(() => initialNetworkId === null ? [] : [initialNetworkId]);
  const activeNetworkId = multiNetworkFilter ? (selectedNetworks.length === 1 ? selectedNetworks[0] : null) : initialNetworkId;
  const [chainMenuOpen, setChainMenuOpen] = useState(false);
  const onNetworkPanelChange = useCallback((panel: string | null) => setChainMenuOpen(panel !== null), []);
  const [filterRowBottom, setFilterRowBottom] = useState(0);
  const dismiss = chainMenuOpen ? () => setChainMenuOpen(false) : onClose;
  useBackHandler(true, dismiss);
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const [search, setSearch] = useState('');
  // Unknown / scam-shaped holdings stay out of the list until asked for.
  const [showSuspicious, setShowSuspicious] = useState(false);

  // Intent swaps are the ONLY non-pool route into the pool, and they are
  // flag + processor gated (fail closed) and EVM-only. Off ⇒ a non-pool asset
  // is not selectable, exactly like every other swap entry point in the app.
  const swapRouteAvailable = !isSui && intentSwapsEnabledForChain(chainId);

  // Shielded balances, from the same provider every other surface reads — so
  // this sheet can never disagree with the balance shown on the form behind it.
  const { data: poolsData } = usePools();
  const balanceDisplay = useBalanceDisplay(chainId);
  const privateByToken = useMemo(() => {
    const map = new Map<string, ReturnType<typeof balanceDisplay>>();
    poolsData.myPools.forEach((pool) => {
      const amount = Number(pool.balanceTokenExact);
      // A zero (or unparseable) shielded balance contributes nothing: the row
      // omits the line rather than printing "0 private".
      if (!Number.isFinite(amount) || amount <= 0) return;
      const key = pool.tokenAddress?.toLowerCase();
      const formatted = balanceDisplay(pool.balanceTokenExact, pool.name, pool.chainId, pool.tokenAddress);
      // Chain-qualified keys: myPools spans chains, and a bare address/symbol
      // key let a foreign row overwrite the active chain's entry — guaranteed
      // for the shared native sentinel (kimi review, finding 3).
      if (key) map.set(`${pool.chainId}:${key}`, formatted);
      // Also keyed by symbol: Sui pools carry a Move coin type rather than an
      // 0x address, so an address-only lookup would miss them.
      map.set(`${pool.chainId}:${pool.name.toUpperCase()}`, formatted);
    });
    return map;
  }, [poolsData.myPools, balanceDisplay]);

  const { address: evmAddress } = useAccount();
  const suiAccount = useCurrentAccount();
  const suiOwner = suiAccount?.address;

  // --- REAL balances ---

  // Native balances per CHAIN, one read on each chain a native row lives on.
  // This used to be a single useBalance pinned to the sheet's chain (pinning
  // was right: unpinned, wagmi answers for whatever chain the WALLET sits on).
  // But an all-chains pay list has a BNB row and a cBTC row too, and the one
  // pinned read left every other chain's native row at "—" for good - which the
  // zero-balance filter then kept as "still loading" (Pat, 2026-09-05). A
  // chain whose read fails stays unknown, never a fake 0.
  const wagmiConfig = useConfig();
  // Sorted, so two callers listing the same chains in a different order share
  // one cache entry instead of paying a cold key each (codex, 2026-09-05).
  const nativeChainIds = useMemo(
    () => (isSui
      ? []
      : [...new Set(tokens.filter((t) => t.isNative && !t.unavailableReason && getChainConfig(t.chainId ?? chainId)?.chainType === 'evm').map((t) => t.chainId ?? chainId))].sort((a, b) => a - b)),
    [isSui, tokens, chainId],
  );
  const nativeQuery = useQuery({
    queryKey: ['tokenSheetNativeBalances', evmAddress, nativeChainIds],
    enabled: !isSui && !!evmAddress && balanceMode === 'wallet' && nativeChainIds.length > 0,
    // No staleTime, on purpose: with a fresh window a cached ZERO survived a
    // remount, so a wallet funded seconds ago kept its native row hidden for
    // the life of the sheet. Default freshness (0) refetches on mount, exactly
    // like the ERC-20 multicall next to it and the useBalance this replaced
    // (codex finding 1, 2026-09-05).
    queryFn: async () => {
      const read = await Promise.all(nativeChainIds.map(async (id) => {
        try {
          const b = await getBalance(wagmiConfig, {
            address: evmAddress as ViemAddress,
            chainId: id as (typeof wagmiConfig)['chains'][number]['id'],
          });
          return [id, Number(formatUnits(b.value, b.decimals))] as const;
        } catch {
          return [id, undefined] as const;
        }
      }));
      const out: Record<number, number> = {};
      for (const [id, value] of read) if (value !== undefined) out[id] = value;
      return out;
    },
  });
  const nativeBalanceByChain = nativeQuery.data;

  // Suspicious rows are left out: they get their own read below.
  const erc20Tokens = useMemo(
    () => (isSui ? [] : tokens.filter((t) => !t.isNative && !t.suspicious && !t.unavailableReason && getChainConfig(t.chainId ?? chainId)?.chainType === 'evm')),
    [isSui, tokens, chainId],
  );

  // A row's chain: its own when the caller lists several chains at once,
  // otherwise the sheet's.
  const chainNameOf = useCallback(
    (id: number) => networks.find((n) => n.id === id)?.name ?? getChainConfig(id)?.displayName ?? holdingsChainName(id) ?? `Chain ${id}`,
    [networks],
  );

  const chainOf = useCallback(
    (token: TokenSelectSheetToken) => token.chainId ?? chainId,
    [chainId],
  );

  const erc20Contracts = useMemo(
    () =>
      evmAddress
        ? erc20Tokens.map((t) => ({
            address: t.address as ViemAddress,
            abi: erc20Abi,
            functionName: 'balanceOf' as const,
            args: [evmAddress],
            // Pinned per TOKEN: an all-chains list reads each balance on the
            // chain that token actually lives on.
            chainId: t.chainId ?? chainId,
          }))
        : [],
    [erc20Tokens, evmAddress, chainId],
  );

  const erc20Query = useReadContracts({
    contracts: erc20Contracts,
    // Wallet balances are only the subject in 'wallet' mode; a spend sheet
    // never shows them, so it must not fan out multicalls for them either.
    query: { enabled: !isSui && balanceMode === 'wallet' && erc20Contracts.length > 0 },
  });
  const erc20Balances = erc20Query.data;

  // Wallet reads in flight. isLoading is pending AND fetching, so a query that
  // is merely disabled (no wallet, a spend sheet) never counts as loading.
  // While this is true an UNKNOWN balance is withheld rather than listed: the
  // pay picker used to paint every row for a beat and then collapse to the
  // ones with a balance (Pat, 2026-09-05).
  const walletBalancesLoading = !isSui && balanceMode === 'wallet'
    && (nativeQuery.isLoading || erc20Query.isLoading);

  const erc20BalanceByAddress = useMemo(() => {
    const map = new Map<string, number>();
    erc20Tokens.forEach((token, i) => {
      const entry = erc20Balances?.[i];
      if (entry?.status === 'success' && typeof entry.result === 'bigint') {
        map.set(`${token.chainId ?? chainId}:${token.address.toLowerCase()}`, Number(formatUnits(entry.result, token.decimals)));
      }
    });
    return map;
  }, [erc20Tokens, erc20Balances, chainId]);

  // Suspicious rows are NEVER read on-chain from here: gating a multicall on
  // `showSuspicious` let the RPC provider correlate the reveal tap with the
  // wallet-address balance reads happening beside it (codex P1). They show
  // only the caller's already-fetched `walletBalance` (Alchemy's, prewarmed
  // for every wallet row regardless of what is expanded).

  // Sui: the *native* SUI balance only — identical to the deposit modal and
  // the action hub. SUI is currently the sole configured Sui asset; a future
  // non-SUI coin type would need its own getBalance({ coinType }) read, so its
  // row honestly renders "—" instead of a wrong or invented number.
  const { data: suiBalanceData, isLoading: suiBalanceLoading } = useSuiClientQuery(
    'getBalance',
    { owner: suiOwner ?? '' },
    { enabled: isSui && !!suiOwner },
  );

  // --- REAL prices (ASP /global/public/token-prices, Alchemy fallback) ---

  // Every chain's prices, off the public-feed grid. This sheet lists tokens
  // across networks, so it wants them all — but it must not ASK for them: the
  // unscoped getAllPrices() it used to call keyed a cache scope the scheduler
  // never warms, so opening the sheet was itself a request.
  const priceMap = useAllChainsPriceMap(chainId);

  // Keyed on the ROW's chain, like its balance and its key already are. This
  // list spans networks and every EVM chain shares one native sentinel
  // address, so a bare address lookup handed a Citrea cBTC row the active
  // chain's ether price. A zero is the ASP's testnet reading for "unknown",
  // not a price; priceFromMap drops those.
  const priceFor = useCallback((token: TokenSelectSheetToken): number | undefined =>
    priceFromMap(priceMap, { chainId: chainOf(token), address: token.address, symbol: token.symbol }), [priceMap, chainOf]);

  // --- Paste-any-address: REAL on-chain metadata ---

  const query = search.trim();
  const isAddressQuery = ADDRESS_RE.test(query);
  const customChainId = activeNetworkId ?? chainId;
  const alreadyListed = isAddressQuery
    && isListedTokenAddressOnChain(tokens, query, customChainId, chainId);
  // EVM-only: a Move coin type is not an 0x-address, so there is nothing to
  // resolve with erc20Abi on Sui.
  //
  // Gated on the caller's opt-in rather than on `balanceMode`. Those were the
  // same thing while the pay sheet was the only picker that could adopt an
  // arbitrary token, but Withdraw's "Receive as" can too: LiFi routes to any
  // ERC-20 and hands it to the user's wallet, and that picker shows no wallet
  // balances. Keying the paste row off the balance mode made those two
  // questions one, so a caller could not answer them differently (Mike, 2026-09-22: "I should be able to select any random
  // Ethereum ERC-20 on withdrawal, no?").
  //
  // `allowCustomSelection` still defaults false, so every picker that has not
  // opted in is unchanged, including the ones the note below names.
  const customEnabled = (!multiNetworkFilter || selectedNetworks.length <= 1) && !isSui && allowCustomSelection && isAddressQuery && !alreadyListed;
  const customAddress = customEnabled ? (query as ViemAddress) : undefined;
  // A paste is read on the network being browsed, and the row carries it.

  const {
    data: customMeta,
    isLoading: customLoading,
    isError: customReadError,
  } = useReadContracts({
    contracts: [
      { address: customAddress, abi: erc20Abi, functionName: 'symbol', chainId: customChainId },
      { address: customAddress, abi: erc20Abi, functionName: 'name', chainId: customChainId },
      { address: customAddress, abi: erc20Abi, functionName: 'decimals', chainId: customChainId },
    ],
    query: { enabled: customEnabled },
  });

  const { data: customBalanceRaw, isLoading: customBalanceLoading } = useReadContract({
    address: customAddress,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: evmAddress ? [evmAddress] : undefined,
    chainId: customChainId,
    // The wallet's own balance of the paste names the wallet: wallet mode only.
    query: { enabled: customEnabled && !!evmAddress && balanceMode === 'wallet' },
  });

  // A non-token address (or a proxy that reverts) fails the reads instead of
  // throwing — `allowFailure` is wagmi's default, so each entry carries its
  // own status and the sheet degrades to an inline message.
  const customToken = useMemo<TokenSelectSheetToken | undefined>(() => {
    if (!customEnabled || !customMeta) return undefined;
    const [symbolRes, nameRes, decimalsRes] = customMeta;
    if (symbolRes?.status !== 'success' || decimalsRes?.status !== 'success') return undefined;
    const decimals = Number(decimalsRes.result);
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) return undefined;
    const symbol = String(symbolRes.result ?? '').trim();
    return {
      symbol: symbol || `${query.slice(0, 6)}…${query.slice(-4)}`,
      name: nameRes?.status === 'success' ? String(nameRes.result ?? '').trim() || undefined : undefined,
      address: query,
      decimals,
      isNative: false,
      chainId: customChainId,
    };
  }, [customEnabled, customMeta, query, customChainId]);

  const customFailed = customEnabled && !customLoading && (customReadError || (!!customMeta && !customToken));

  // --- Rows: filter, then sort by REAL USD value (no price ⇒ alphabetical) ---

  const rows = useMemo<TokenRow[]>(() => {
    const balanceOf = (token: TokenSelectSheetToken): number | undefined => {
      if (getChainConfig(chainOf(token))?.chainType === 'stellar') return token.walletBalance;
      if (getChainConfig(chainOf(token))?.chainType === 'sui') {
        if (!token.isNative || !suiBalanceData) return undefined;
        return Number(formatUnits(BigInt(suiBalanceData.totalBalance), token.decimals));
      }
      // Holdings-only chain: the wallet poll's figure, no read of our own.
      if (token.unavailableReason) return token.walletBalance;
      if (token.isNative) {
        // Read on the ROW's chain (see nativeQuery): undefined until it lands,
        // or for a chain whose read failed.
        return nativeBalanceByChain?.[chainOf(token)];
      }
      if (token.suspicious) {
        return token.walletBalance;
      }
      return erc20BalanceByAddress.get(`${chainOf(token)}:${token.address.toLowerCase()}`);
    };

    const toRow = (token: TokenSelectSheetToken, custom: boolean): TokenRow => {
      const balance = balanceMode !== 'wallet'
        ? undefined // a spend sheet is about the SHIELDED figure, nothing else; 'none' shows no figure at all
        : custom
          ? (customBalanceRaw != null ? Number(formatUnits(customBalanceRaw as bigint, token.decimals)) : undefined)
          : balanceOf(token);
      const price = priceFor(token);
      // Read with the ROW's chain (an all-chains list spans several).
      const rowChain = chainOf(token);
      const priv = privateByToken.get(`${rowChain}:${token.address.toLowerCase()}`)
        ?? privateByToken.get(`${rowChain}:${token.symbol.toUpperCase()}`); // not-rendered: map key
      return {
        key: `${custom ? 'custom' : 'pool'}:${rowChain}:${token.address.toLowerCase()}`,
        symbol: token.symbol,
        name: token.name,
        logoUrl: token.logoUrl,
        address: token.address,
        decimals: token.decimals,
        isNative: !!token.isNative,
        chainId: rowChain,
        suspicious: !!token.suspicious,
        comingSoon: !!token.comingSoon,
        depositPaused: !!token.depositPaused,
        ...(token.unavailableReason ? { unavailableReason: token.unavailableReason } : {}),
        balance,
        usdValue: price != null && balance != null
          ? balance * price
          : (token.unavailableReason ? token.walletUsdValue : undefined),
        // Custom (pasted) tokens are not pool assets, so they have no shielded
        // balance by definition.
        ...(!custom && priv && balanceMode !== 'none' ? { privateBalance: priv.text } : {}),
        poolSupported: !custom,
        custom,
        poolAsset: !custom && !!token.poolAsset,
      };
    };

    const needle = query.toLowerCase();
    const configured = tokens
      .filter((t) => multiNetworkFilter ? (!selectedNetworks.length || selectedNetworks.includes(t.chainId ?? chainId)) : (activeNetworkId === null || (t.chainId ?? chainId) === activeNetworkId))
      .filter(
        (t) =>
          !needle
          || t.symbol.toLowerCase().includes(needle)
          || (t.name ?? '').toLowerCase().includes(needle)
          || t.address.toLowerCase().includes(needle),
      )
      .map((t) => toRow(t, false));

    // Ranked by the figure the sheet is ABOUT: shielded balance on a spend
    // sheet, wallet USD on a pay sheet. Rows without that figure keep a stable
    // alphabetical order (a missing value is never guessed).
    // 'none' ranks nothing: with no figure on the rows there is nothing to
    // rank BY, so every row falls through to the stable alphabetical order.
    const rankOf = (r: TokenRow) => (balanceMode === 'none'
      ? null
      : balanceMode === 'shielded'
        ? (r.privateBalance != null ? parseFloat(String(r.privateBalance).replace(/[^0-9.]/g, '')) || 0 : null)
        : (r.usdValue ?? null));
    const priced = configured.filter((r) => rankOf(r) != null);
    const unpriced = configured.filter((r) => rankOf(r) == null);
    priced.sort((a, b) => (rankOf(b)! - rankOf(a)!) || a.symbol.localeCompare(b.symbol));
    unpriced.sort((a, b) => a.symbol.localeCompare(b.symbol));

    // Suspicious rows always sort last, so revealing them appends rather than
    // reshuffling the list the user was already reading.
    const bySuspicion = (a: TokenRow, b: TokenRow) => Number(a.suspicious) - Number(b.suspicious);
    const sorted = [...priced, ...unpriced].sort(bySuspicion);
    // A pay picker lists what can actually fund the deposit. An unknown
    // balance is withheld while the wallet reads are in flight (else the whole
    // catalog flashes up and then collapses) and kept once they have landed,
    // since "unknown" is then honest and the row says "—". The current
    // selection always stays.
    // A pay picker is grouped (Mike, 2026-09-18): first what the wallet HOLDS
    // (the deposit it can fund today), then every pool asset it does not hold,
    // so the sheet always answers "what can I shield here" - from an empty or
    // disconnected wallet it is simply the pool list. A wallet-fed row that is
    // not a pool asset and holds nothing is dropped as before: an unknown
    // balance is withheld while the wallet reads are in flight (else the row
    // flashes up and collapses) and kept once they have landed, since
    // "unknown" is then honest and the row says "—". The current selection
    // always stays.
    const isSelectedRow = (r: TokenRow) => r.address.toLowerCase() === selectedAddress.toLowerCase()
      && (selectedChainId === undefined || r.chainId === selectedChainId);
    const grouped = hideZeroBalances && balanceMode === 'wallet'
      ? sorted.flatMap((r): TokenRow[] => {
        if (r.balance != null && r.balance > 0) return [{ ...r, section: 'wallet' }];
        if (r.poolAsset || r.comingSoon) return [{ ...r, section: 'pools' }];
        if ((r.balance == null && !walletBalancesLoading) || isSelectedRow(r)) return [{ ...r, section: 'wallet' }];
        return [];
      })
      : sorted;
    return customToken ? [{ ...toRow(customToken, true), section: hideZeroBalances && balanceMode === 'wallet' ? 'wallet' : undefined }, ...grouped] : grouped;
  }, [
    chainOf,
    priceFor,
    tokens,
    query,
    suiBalanceData,
    nativeBalanceByChain,
    erc20BalanceByAddress,
    walletBalancesLoading,
    customToken,
    customBalanceRaw,
    privateByToken,
    hideZeroBalances,
    balanceMode,
    selectedAddress,
    selectedChainId,
    activeNetworkId,
    multiNetworkFilter,
    selectedNetworks,
    chainId,
  ]);

  // Rows the list actually renders, plus how many are being withheld: the
  // suspicious ones only appear once the user asks for them.
  const suspiciousCount = useMemo(() => rows.filter((r) => r.suspicious).length, [rows]);
  const visibleRows = useMemo(
    () => {
      if (showSuspicious) return rows;
      return rows.filter((r) => (
        !r.suspicious
        // Typing an EXACT address is itself the reveal (Pat, 2026-08-31): the
        // spam filter exists to hide AIRDROPPED lookalikes nobody asked for, and
        // a user who pasted this precise contract has asked for it. Without
        // this, pasting the address of a token Alchemy already flagged showed
        // nothing at all: `alreadyListed` suppresses the custom row, and the
        // configured row stays hidden behind the reveal (codex P2 #6). Scoped to
        // the exact match, so unrelated suspicious rows stay hidden.
        || (isAddressQuery && r.address.toLowerCase() === query.toLowerCase())
      ));
    },
    [rows, showSuspicious, isAddressQuery, query],
  );

  // Shared input tokens resolve in both color schemes.

  // One row, shared by the grouped and the flat list.
  const renderRow = useCallback(({ item: row }: { item: TokenRow }) => {
    const isSelected = row.address.toLowerCase() === selectedAddress.toLowerCase()
      && row.chainId === (selectedChainId ?? chainId);
    // Only pool assets are selectable, with one deliberate exception:
    // a token the user PASTED.
    //
    // The original rule conflated two different things. A DESTINATION
    // pool asset must be one the pool accepts. A PAY token is any token
    // the user holds, swapped into a pool asset on the way in - that is
    // the whole point of swap-into-deposit, so refusing non-pool rows
    // there refused the feature (QA B-c: a pasted LINK could not be
    // used to pay).
    //
    // Custom rows only ever appear in 'wallet' mode (see customEnabled),
    // i.e. the pay-token sheet, so this exemption cannot leak into a
    // destination picker. Pasting a contract address is an explicit,
    // voluntary act, so it also bypasses the scam heuristic that hides
    // AIRDROPPED lookalikes nobody asked for (Pat, 2026-08-31).
    // A pool that has not opened yet overrides both: it IS a pool
    // asset, it just cannot take a deposit today.
    const selectable = !row.comingSoon && !row.unavailableReason
      && (row.poolSupported || (row.custom && allowCustomSelection));
    // No chain filter ⇒ the list spans chains, and the same symbol
    // appears once per chain. Name it.
    // The share this row earns through: itself when it IS a share, else
    // the share its deposit wraps into. By pay token, not by ERC-20
    // underlying: the native coin (ETH into ppETH) has none, and the
    // line went missing next to ETH while it showed for USDC/USDT
    // (Pat, 2026-09-18). A SPEND sheet keeps the legacy line, where
    // it is the truth.
    const shareAddress = isShareSymbol(row.symbol)
      ? row.address
      : balanceMode !== 'shielded'
        ? getConfiguredDepositRouteForPayToken(row.chainId, { address: row.address, isNative: row.isNative })?.ppUSDC
        : undefined;
    // The yield wording, when this row has one. A pay row the router
    // wraps on the way in is NOT closed: only its plain Entrypoint
    // deposit is (codex on f442e3b). Every deposit-side sheet, not
    // just the wallet one, and the CONFIGURED route rather than the
    // vault-verified one: the destination picker called USDC
    // "Deposits closed" on the very screen where picking it deposits
    // into ppUSDC (Pat, 2026-09-12). A pool that has not opened
    // outranks it (comingSoonSubtitle).
    const yieldLine = comingSoonSubtitle(row) || row.unavailableReason
      ? null
      : shareSubtitle(row.symbol)
        ?? (balanceMode !== 'shielded'
          ? wrapsIntoShareSubtitle(getKnownTokenMetadata(shareAddress ?? '', row.chainId)?.symbol)
          : null);
    const assetLabel = balanceMode === 'shielded' ? poolDisplayLabel(row.symbol, row.chainId) : displayTokenSymbol(row.symbol);
    return (
      <PickerRow key={row.key} selected={isSelected}
          disabled={!selectable}
          onPress={() => {
            // A pasted token is in no caller list, so `configured` misses
            // it; hand back the resolved custom token instead of dropping
            // the press silently.
            const configured = tokens.find(
              (t) => t.address.toLowerCase() === row.address.toLowerCase()
                && (t.chainId ?? chainId) === row.chainId,
            );
            if (configured) onSelectToken(configured);
            else if (row.custom && allowCustomSelection && customToken) onSelectToken(customToken);
          }}
          accessibilityState={{ selected: isSelected, disabled: !selectable }}
          aria-pressed={isSelected}
          testID={`token-select-row-${row.symbol}`}
          accessibilityRole="button"
          accessibilityLabel={`${assetLabel} on ${chainNameOf(row.chainId)}`}>
        <View pointerEvents="none" className={!selectable ? 'opacity-50' : ''}><TokenNetworkIcon symbol={row.symbol} chainId={row.chainId} logoUri={row.logoUrl} /></View>
        <View pointerEvents="none" className="min-w-0 flex-1 gap-[2px]">
          <View className="flex-row flex-wrap items-center gap-[6px]">
            <Text className={`font-pp-sans-medium text-[18px] leading-[24px] ${optionLabelColor(!selectable)}`} numberOfLines={1}>
              {assetLabel}
            </Text>
          </View>
          {row.suspicious ? (
            <Text className="font-pp-medium text-[11px] text-warning" numberOfLines={1}>
              Unverified · check the address
            </Text>
          ) : null}
          <Text className="font-pp-regular text-[14px] leading-[20px] text-text-secondary" numberOfLines={1}>
            {activeNetworkId !== null && !row.isNative
              ? `${row.address.slice(0, 6)}…${row.address.slice(-4)}`
              : chainNameOf(row.chainId)}
          </Text>
          {yieldLine && balanceMode !== 'wallet' ? (
            <ShareYieldSubtitle chainId={row.chainId} shareAddress={shareAddress} fallback={yieldLine} suffix="" />
          ) : (comingSoonSubtitle(row) ?? row.unavailableReason ?? (!yieldLine && getKnownTokenMetadata(row.address, row.chainId)?.withdrawOnly ? LEGACY_ASSET_SUBTITLE : null)) ? (
            <Text className="font-pp-regular text-[12px] text-text-secondary" numberOfLines={1}>
              {comingSoonSubtitle(row) ?? row.unavailableReason ?? LEGACY_ASSET_SUBTITLE}
            </Text>
          ) : null}
          {balanceMode === 'wallet' && !row.comingSoon && !row.unavailableReason && !row.poolSupported && !swapRouteAvailable ? (
            <Text className="font-pp-regular text-[11px] text-text-muted">
              Not accepted by this pool
            </Text>
          ) : null}
        </View>
        <View pointerEvents="box-none" className="items-end gap-[4px]">
          {/* A pending read gets Skullet; a settled unknown is omitted. */}
          {balanceMode === 'wallet' && row.balance == null && (row.custom ? customBalanceLoading : isSui ? suiBalanceLoading : walletBalancesLoading) && <Skeleton width={72} height={24} accessibilityLabel="Loading wallet balance" />}
          {balanceMode !== 'none' && row.balance != null ? (
            <Text pointerEvents="none" className="font-pp-sans-medium text-[18px] leading-[24px] text-text">
              {localizeFigures(formatTokenBalance(row.balance, row.symbol))}
            </Text>
          ) : null}
          {balanceMode === 'wallet' && row.usdValue != null && (
            <Text pointerEvents="none" className="font-pp-regular text-[14px] leading-[20px] text-text-secondary">
              {localizeFigures(pickerUsd.format(row.usdValue))}
            </Text>
          )}
          {row.privateBalance && balanceMode !== 'wallet' ? (
            <View pointerEvents="box-none" className="flex-row items-center gap-[5px]">
              <Text pointerEvents="none" className="font-pp-sans-medium text-[18px] leading-[24px] text-text"><FigureText text={row.privateBalance} /> private</Text>
            </View>
          ) : null}
        </View>
      </PickerRow>
    );
  }, [selectedAddress, selectedChainId, chainId, allowCustomSelection, balanceMode, tokens, onSelectToken,
    customToken, chainNameOf, activeNetworkId, swapRouteAvailable, customBalanceLoading, isSui, suiBalanceLoading, walletBalancesLoading]);

  // A single list: retain funded-first ordering without implying a separate
  // portfolio-discovery source for the configured assets below it.
  const listItems = useMemo(() => [
    ...visibleRows.filter((r) => r.section !== 'pools'),
    ...visibleRows.filter((r) => r.section === 'pools'),
  ], [visibleRows]);

  const sheet = (
    <PickerSheetFrame modalOwnsEscape={inModal} title={title} closeLabel="Close token selector" testID="token-select-sheet" onClose={onClose} onEscape={dismiss}>
        <View className="z-[20] flex-row items-center gap-[8px] px-[16px]" onLayout={({ nativeEvent: { layout } }) => setFilterRowBottom(layout.y + layout.height)}>
          <SearchField picker={multiNetworkFilter}
            className="min-w-0 flex-1"
            placeholder="Search tokens"
            accessibilityLabel="Search name or paste address"
            value={search}
            onChangeText={setSearch}
            onFocus={() => setChainMenuOpen(false)}
          />
          {networks.length > 0 && (multiNetworkFilter ? (
            <NetworkFilter picker networks={new Map(networks.map(n => [n.id, n.name]))} selected={selectedNetworks} onChange={setSelectedNetworks} open={chainMenuOpen} onOpen={onNetworkPanelChange} />
          ) : (
            <SelectorTrigger filter onPress={() => setChainMenuOpen(!chainMenuOpen)} expanded={chainMenuOpen}
              className="max-w-[160px]" accessibilityLabel="Filter by chain" testID="token-sheet-chain-trigger">
              {activeNetworkId !== null && <ChainLogo chain={chainLogoChainFor(activeNetworkId)} size={18} />}
              <Text numberOfLines={1} className="max-w-[100px] shrink font-pp-sans-medium text-[15px] text-text">{activeNetworkId === null ? 'All chains' : chainNameOf(activeNetworkId)}</Text>
            </SelectorTrigger>
          ))}
        </View>
        <View className="h-[12px]" />
        {chainMenuOpen && !multiNetworkFilter && (
          <>
            <Pressable className="absolute inset-x-0 bottom-0 z-20"
              // nw-keep(measured-or-inset): cover the list while keeping the search, trigger and close button reachable.
              style={{ top: filterRowBottom }} accessibilityRole="button" accessibilityLabel="Dismiss chain filter" onPress={() => setChainMenuOpen(false)} />
            <MenuSurface onAccessibilityEscape={() => setChainMenuOpen(false)} className="absolute right-[16px] z-30 mt-[4px] max-h-[360px] w-[240px] p-[6px]"
              // nw-keep(measured-or-inset): anchor to the filter row including the sheet safe area and scaled header.
              style={{ top: filterRowBottom }}>
              <ScrollView keyboardShouldPersistTaps="handled">
                {networks.length > 1 && (
                  <MenuOption showCheck selected={activeNetworkId === null} className="min-h-[40px]"
                    onPress={() => { onSelectNetwork(null); setChainMenuOpen(false); }} accessibilityRole="button" aria-pressed={activeNetworkId === null}>
                    <Text className="flex-1 font-pp-medium text-[14px] text-text">All chains</Text>
                  </MenuOption>
                )}
                {[...networks].sort((a, b) => supportedChainIds.indexOf(a.id) - supportedChainIds.indexOf(b.id)).map(net => (
                  <MenuOption showCheck key={net.id} selected={net.id === activeNetworkId} disabled={!!net.unavailableReason}
                    className="min-h-[40px]"
                    onPress={() => { onSelectNetwork(net.id); setChainMenuOpen(false); }}
                    aria-pressed={net.id === activeNetworkId} testID={`token-sheet-network-${net.id}`}>
                    <ChainLogo chain={chainLogoChainFor(net.id)} size={18} />
                    <View className="flex-1"><Text className={`font-pp-medium text-[14px] ${optionLabelColor(!!net.unavailableReason)}`}>{net.name}</Text>
                      {net.unavailableReason && <Text className="font-pp-regular text-[12px] leading-[16px] text-text-secondary">{net.unavailableReason}</Text>}
                    </View>
                  </MenuOption>
                ))}
              </ScrollView>
            </MenuSurface>
          </>
        )}

        {/* Virtualized: a wallet can hold hundreds of tokens, and each row
            carries a logo and a balance. Only the rows near the viewport mount. */}
        <FlatList
          accessibilityElementsHidden={chainMenuOpen} importantForAccessibility={chainMenuOpen ? 'no-hide-descendants' : 'auto'}
          className="flex-1"
          contentContainerClassName="px-[16px] pb-[16px]"
          keyboardShouldPersistTaps="handled"
          data={listItems}
          keyExtractor={(item) => item.key}
          renderItem={renderRow}
          initialNumToRender={14}
          maxToRenderPerBatch={14}
          windowSize={7}
          ListHeaderComponent={
            <>
              {balanceMode !== 'none' && (visibleRows.length > 0 || (customEnabled && customLoading) || (walletBalancesLoading && hideZeroBalances)) && (
                <View className={`flex-row items-center justify-between gap-[12px] ${TOKEN_ROW_INSET} pt-[8px] pb-[4px]`}>
                  <Text className="font-pp-regular text-[14px] leading-[20px] text-text-secondary" testID="token-select-asset-label">Asset</Text>
                  <Text className="text-right font-pp-regular text-[14px] leading-[20px] text-text-secondary" testID="token-select-balance-label">
                    {balanceMode === 'wallet' ? 'Wallet balance' : 'Shielded balance'}
                  </Text>
                </View>
              )}
              {customEnabled && customLoading && (
                <SkeletonGroup className={pickerRowClass(false)} label={`Reading token ${query.slice(0, 6)}…${query.slice(-4)} from chain`}>
                  <View aria-hidden className="h-[32px] w-[32px] shrink-0" />
                  <View className="min-w-0 flex-1 gap-[2px]">
                    <Skeleton width={80} height={24} />
                    <Text className="font-pp-regular text-[14px] leading-[20px] text-text-secondary">{query.slice(0, 6)}…{query.slice(-4)}</Text>
                  </View>
                </SkeletonGroup>
              )}
              {customFailed && (
                <Text className={`${TOKEN_ROW_INSET} pb-[10px] font-pp-regular text-[12px] text-warning`} testID="token-select-custom-error">
                  Couldn&apos;t read this token. No ERC-20 symbol/decimals at that address on this network.
                </Text>
              )}
              {visibleRows.length === 0 && !customEnabled ? (<Text className={`${TOKEN_ROW_INSET} py-[16px] font-pp-regular text-[13px] text-text-muted`}>
                  {/* Loading is checked BEFORE the search: while balances are still
                      in flight a matching row is merely withheld, and "No token
                      matches USDC" would be a lie about a token that is only
                      waiting on its balance (codex finding 2, 2026-09-05). */}
                  {walletBalancesLoading && hideZeroBalances ? <InlineFigureSkeleton width={128} label="Reading wallet balances" /> : query
                      ? `No token matches “${query}”.`
                      : balanceMode === 'shielded'
                        ? 'No pools with a shielded balance yet.'
                        : 'No tokens to show.'}
                </Text>
              ) : null}
            </>
          }
          ListFooterComponent={
            <>
              {/* Withheld holdings, offered rather than hidden: unpriced airdrops,
                  impersonators of a configured asset, homoglyph/link metadata (see
                  services/token-spam-filter). Mainnets only — nothing on a test
                  network is ever marked. */}
              {suspiciousCount > 0 ? (
                <Pressable
                  className="mt-[6px] flex-row items-center justify-center gap-[6px] rounded-inner py-[10px] interaction-surface active:bg-control-pressed"
                  onPress={() => setShowSuspicious((v) => !v)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showSuspicious }}
                  testID="token-sheet-toggle-suspicious"
                >
                  {/* nw-keep(data-color): glyph color is a runtime theme token (vector-icon sink) */}
                  <AppIcon name={showSuspicious ? "eye-off" : "eye"} size={13} color={colors.textMuted} />
                  <Text className="font-pp-regular text-[12px] text-text-muted">
                    {showSuspicious
                      ? `Hide ${suspiciousCount} unknown or suspicious`
                      : `Show ${suspiciousCount} unknown or suspicious token${suspiciousCount === 1 ? '' : 's'}`}
                  </Text>
                </Pressable>
              ) : null}
            </>
          }
        />

    </PickerSheetFrame>
  );
  return inModal ? <Modal transparent visible animationType="none" onRequestClose={dismiss}>{sheet}</Modal> : sheet;
}
