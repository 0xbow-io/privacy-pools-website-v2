// Moving a Privacy Pools v1 deposit into this app (app/move-from-v1.tsx).
// PURE module: static env reads and constants, no react-native imports.
//
// ON unless EXPO_PUBLIC_MOVE_FROM_V1 is "false". Read through STATIC
// `process.env.EXPO_PUBLIC_*` members: Expo only inlines those.

export const MOVE_FROM_V1_ENABLED: boolean =
  process.env.EXPO_PUBLIC_MOVE_FROM_V1?.trim().toLowerCase() !== 'false';

export type V1Chain = {
  id: number;
  entrypoint: `0x${string}`;
  /** Brevis approves deposits here beside 0xbow, and the entrypoint holds one root for both lists. */
  brevis?: true;
};

/** Every chain that is in v1 and in this app. */
export const V1_CHAINS: readonly V1Chain[] = [
  { id: 1, entrypoint: '0x6818809EefCe719E480a7526D76bD3e561526b46' },
  { id: 42161, entrypoint: '0x44192215FEd782896BE2CE24E0Bfbf0BF825d15E' },
  { id: 10, entrypoint: '0x44192215FEd782896BE2CE24E0Bfbf0BF825d15E' },
  { id: 56, entrypoint: '0x44192215FEd782896BE2CE24E0Bfbf0BF825d15E', brevis: true },
];

/** One transaction instead of two: only on Ethereum, where the contract for it is. */
export const V1_ONE_STEP_CHAIN_ID = 1;
export const V1_ONE_STEP_ENTRYPOINT = V1_CHAINS.find(({ id }) => id === V1_ONE_STEP_CHAIN_ID)!.entrypoint;

/** The one-transaction contract for the live vault, as services/v1-move/migrator.ts derives it. */
export const V1_MIGRATOR: `0x${string}` = '0x289dd0ddA2CaA7401E481bdD5924e59914bbF767';

/** Only that contract deposits from its own address, and only with money a v1 pool just paid it. */
export function isMoveFromV1(tx: { type: string; chainId?: number; fullAddress?: string }): boolean {
  return tx.type === 'Deposit' && tx.chainId === V1_ONE_STEP_CHAIN_ID && tx.fullAddress?.toLowerCase() === V1_MIGRATOR.toLowerCase();
}

/** Overrides are for a local fork only; deployed builds leave them unset. */
export const V1_RELAYER_URL = process.env.EXPO_PUBLIC_V1_RELAYER_URL?.trim() || 'https://fastrelay.xyz';
export const V1_ASP_URL = process.env.EXPO_PUBLIC_V1_ASP_URL?.trim() || 'https://api.0xbow.io';
export const V1_BREVIS_URL = 'https://brevis-asp-endpoint.brevis.network';
export const V1_FILES_URL = 'https://v1.privacypools.com';

export type V1Symbol = 'ETH' | 'USDC' | 'USDT' | 'BNB';

/** One value for each pool of a chain. */
export type V1BySymbol<T> = { [S in V1Symbol]?: T };

export type V1Pool = {
  chainId: number;
  symbol: V1Symbol;
  decimals: number;
  /** The asset as the v1 contracts and relayer name it. */
  asset: `0x${string}`;
  pool: `0x${string}`;
  scope: bigint;
  /** At or just before the block of the pool's first event. */
  deploymentBlock: bigint;
  /** This app has no yield pool for the asset, so it goes to the ordinary one. */
  plain?: true;
};

/** One address can be a pool on several chains, so never look one up without its chain. */
export const V1_POOLS: readonly V1Pool[] = [
  {
    chainId: 1,
    symbol: 'ETH',
    decimals: 18,
    asset: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE',
    pool: '0xF241d57C6DebAe225c0F2e6eA1529373C9A9C9fB',
    scope: 4916574638117198869413701114161172350986437430914933850166949084132905299523n,
    deploymentBlock: 22153707n,
  },
  {
    chainId: 1,
    symbol: 'USDC',
    decimals: 6,
    asset: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    pool: '0xb419c2867aB3CBc78921660cB95150d95A94ce86',
    scope: 16452108168275993030962142353354044100680963945240756716593099151407051066232n,
    deploymentBlock: 22988431n,
  },
  {
    chainId: 1,
    symbol: 'USDT',
    decimals: 6,
    asset: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
    pool: '0xe859C0bD25f260BaEE534Fb52e307D3b64D24572',
    scope: 15021418340692283880916004685565940332387258944710606800522765380598358159605n,
    deploymentBlock: 22988421n,
  },
  {
    chainId: 42161,
    symbol: 'ETH',
    decimals: 18,
    asset: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE',
    pool: '0x4626A182030D9e98b13f690FFF3C443191a918ff',
    scope: 8660557530481358570801571473337513404087042974825976936311383951650375938465n,
    deploymentBlock: 404391809n,
  },
  {
    chainId: 42161,
    symbol: 'USDC',
    decimals: 6,
    asset: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
    pool: '0x3706e38af05bf0158BCdbB46239f8289980b093f',
    scope: 19314316433070648921215665277427138450050666275686107272761703472573535400848n,
    deploymentBlock: 411197154n,
  },
  {
    chainId: 10,
    symbol: 'ETH',
    decimals: 18,
    asset: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE',
    pool: '0x4626A182030D9e98b13f690FFF3C443191a918ff',
    scope: 16871220592891773056516988350205562991488723955554544490977388368863952064937n,
    deploymentBlock: 144288142n,
  },
  {
    chainId: 10,
    symbol: 'USDC',
    decimals: 6,
    asset: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85',
    pool: '0xe4410f6827FA04cE096975D07A9924ABb65316e3',
    scope: 5236848450208851871311432375730508541417407259558692630007824662601644796331n,
    deploymentBlock: 145160973n,
  },
  {
    chainId: 56,
    symbol: 'BNB',
    decimals: 18,
    asset: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE',
    pool: '0x4626A182030D9e98b13f690FFF3C443191a918ff',
    scope: 11123939809302748675379459504943549959694064271441044886820019404791514187711n,
    deploymentBlock: 69568985n,
    plain: true,
  },
  {
    chainId: 56,
    symbol: 'USDT',
    decimals: 18,
    asset: '0x55d398326f99059fF775485246999027B3197955',
    pool: '0x2ad9802Dc8b9b4022aDED1C6c8A7261970D84855',
    scope: 17156790482061047661687641619709167670419806298440661420675748742820932674245n,
    deploymentBlock: 76430320n,
  },
];

/** v1 assets with no pool here. */
export const V1_NOT_HERE = 'USDS, sUSDS, DAI, wstETH, WBTC, USDe, USD1, frxUSD, wOETH, fxUSD, BOLD, yUSND, ETH on Base';

export const v1PoolsOn = (chainId: number): V1Pool[] => V1_POOLS.filter((pool) => pool.chainId === chainId);

export const findV1Pool = (chainId: number, symbol: string): V1Pool | undefined =>
  V1_POOLS.find((pool) => pool.chainId === chainId && pool.symbol === symbol);

/** The pool of something this app read or wrote itself, so it is always there. */
export function v1PoolOf(of: { chainId: number; symbol: V1Symbol }): V1Pool {
  const pool = findV1Pool(of.chainId, of.symbol);
  if (!pool) throw new Error('Unknown v1 pool');
  return pool;
}

/**
 * The most a relayer may take, for either way of moving. The v1 entrypoint
 * enforces it for a withdrawal to an address. The migrator contract has no limit
 * of its own, so there this app is the only thing that does.
 */
export const V1_MAX_RELAY_FEE_BPS = 1000n;

/** SHA-256 of the v1 withdrawal proving files, from privacy-pools-core-sdk 1.5.0. */
export const V1_PROVING_FILES = {
  wasm: { path: '/artifacts/withdraw.wasm', sha256: '36cda22791def3d520a55c0fc808369cd5849532a75fab65686e666ed3d55c10' },
  vkey: { path: '/artifacts/withdraw.vkey', sha256: '666bd0983b20c1611543b04f7712e067fbe8cad69f07ada8a310837ff398d21e' },
  zkey: { path: '/artifacts/withdraw.zkey', sha256: '2a893b42174c813566e5c40c715a8b90cd49fc4ecf384e3a6024158c3d6de677' },
} as const;
