// Fixed UTC dates, feeds and vaults come exclusively from public protocol data.
// The scheduler owns these archive RPC reads even when no wallet is connected.
import { isAddress, parseAbi, type Address } from 'viem';
import { lastHourlyObservation } from './indexed-portfolio-history';
import { waitForFeed } from './chain-sweep';
import type { PpUsdcRateHistoryResponse } from './api-types';
import { FEED_PROTOCOL_TVL, type HistoricalPriceComponent, type ProtocolTvlPage } from './protocol-tvl-history';
import { publicFeeds, feedData } from './public-feed-scheduler';
import { MULTICALL3_ADDRESS } from './share-rate-history';
import { publicShareRateClient } from './share-rate-feed';
import { feedYieldRateHistory } from './yield-feed-grid';
import type { YieldFeedResult } from './yield-feeds';

export const FEED_PORTFOLIO_PRICES = 'public-portfolio-price-history';
const DAY = 86_400_000;
const oracle = parseAbi(['function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)']);
type PriceSample = Pick<ProtocolTvlPage['series'][number], 'at' | 'components' | 'priced'>;

async function heldPublicFeed<T>(key: string) {
  if (!await waitForFeed(publicFeeds, key, 60_000)) return undefined;
  return feedData(publicFeeds.read<T>(key));
}

export async function fetchRecentPortfolioPrices(): Promise<PriceSample[]> {
  const page = await heldPublicFeed<ProtocolTvlPage>(FEED_PROTOCOL_TVL);
  if (!page) throw new Error('Public daily price history is pending');
  const last = page.series.at(-1);
  if (!last?.components || !/^0x[\da-f]{64}$/i.test(last.at) || page?.seriesHasMore
    || page?.priceRule !== 'chainlink-served-at-sample' || page.sampleIntervalSeconds !== DAY / 1000) return [];
  const catalog = last.components;
  const end = Math.floor(Date.now() / DAY) * DAY;
  // Bound the daily archive work during a prolonged outage of the source series.
  const start = Math.max(Number(BigInt(last.at)) * 1000 + DAY, end - 30 * DAY);
  if (start > end) return [];
  const shares = catalog.filter(c => c.kind === 'erc4626');
  const histories = await Promise.all(shares.map(async c => {
    const key = feedYieldRateHistory(Number(c.chainId), c.asset);
    if (!publicFeeds.registered().includes(key)) return [];
    const feed = await heldPublicFeed<YieldFeedResult<PpUsdcRateHistoryResponse>>(key);
    return feed?.status === 'ok' && feed.value.chainId === c.chainId
      && feed.value.ppUsdcAddress.toLowerCase() === c.asset.toLowerCase() ? feed.value.snapshots : [];
  }));
  if (shares.length && histories.every(rows => !rows.length)) throw new Error('Public vault history is pending');
  const chains = [...new Set(catalog.filter(c => c.priceSource === 'chainlink').map(c => c.feedChainId))];
  const days: PriceSample[] = [];
  for (let day = start; day <= end; day += DAY) {
    const observations = histories.map(rows => lastHourlyObservation(rows, day));
    const quotes = new Map<string, string>();
    await Promise.all(chains.map(async chain => {
      if (!chain) return;
      const anchor = observations.find((row, i) => row && shares[i].chainId === chain);
      const client = publicShareRateClient(Number(chain));
      if (!anchor || !client) return;
      const addresses = [...new Set(catalog.filter(c => c.feedChainId === chain && c.priceSource === 'chainlink')
        .map(c => c.aggregator).filter((a): a is Address => !!a && isAddress(a)))];
      if (!addresses.length) return;
      try {
        const results = await client.multicall({ multicallAddress: MULTICALL3_ADDRESS, blockNumber: BigInt(anchor.observationBlock),
          contracts: addresses.map(address => ({ address, abi: oracle, functionName: 'latestRoundData' as const })) });
        results.forEach((r, i) => {
          if (r.status !== 'success') return;
          const [round, answer, , updated, answeredIn] = r.result;
          if (answer > 0n && updated > 0n && updated <= BigInt(Math.floor(day / 1000)) && answeredIn >= round)
            quotes.set(chain + ':' + addresses[i], String(answer));
        });
      } catch { /* An RPC without archive state leaves those components unpriced. */ }
    }));
    const components = catalog.flatMap((c): HistoricalPriceComponent[] => {
      const price = c.priceSource === 'stablecoin-peg' ? c.price : quotes.get(c.feedChainId + ':' + c.aggregator);
      if (!price) return [];
      if (c.kind === 'token') return [{ ...c, price }];
      const rate = observations[shares.indexOf(c)];
      if (!rate || rate.assetDecimals !== c.underlyingDecimals || rate.shareDecimals !== c.decimals || !/^\d+$/.test(rate.exchangeRate)) return [];
      return [{ ...c, price, assetsPerShareUnit: rate.exchangeRate }];
    });
    if (components.length) days.push({ at: '0x' + (day / 1000).toString(16).padStart(64, '0'), priced: true, components });
  }
  return days;
}
