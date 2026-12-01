import { formatLog, numberToHex, parseEventLogs, toEventSelector, type AbiEvent, type Address, type PublicClient } from 'viem';

const DECODE_BATCH = 16;

/** Same public range and event topics as viem getLogs({ events }). Yield between
 * decode batches so a large registry response cannot monopolize the UI thread. */
export async function publicKeystoreLogs<const Events extends readonly AbiEvent[]>(
  client: Pick<PublicClient, 'request'>, address: Address, events: Events, fromBlock: bigint, toBlock: bigint,
) {
  const raw = await client.request({ method: 'eth_getLogs', params: [{
    address, topics: [events.map(event => toEventSelector(event))], fromBlock: numberToHex(fromBlock), toBlock: numberToHex(toBlock),
  }] });
  const decode = (start: number) => parseEventLogs({
    abi: events, strict: false, logs: raw.slice(start, start + DECODE_BATCH).map(log => formatLog(log)),
  });
  let lastYield = performance.now();
  const result = decode(0);
  for (let start = DECODE_BATCH; start < raw.length; start += DECODE_BATCH) {
    if (performance.now() - lastYield >= 6) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      lastYield = performance.now();
    }
    result.push(...decode(start));
  }
  return result;
}
