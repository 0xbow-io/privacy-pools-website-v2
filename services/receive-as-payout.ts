import { decodeEventLog, parseAbiItem, zeroAddress, type Hex } from 'viem';

const completed = parseAbiItem('event LiFiGenericSwapCompleted(bytes32 indexed transactionId, string integrator, string referrer, address receiver, address fromAssetId, address toAssetId, uint256 fromAmount, uint256 toAmount)');

function assetKey(address: string): string {
  const key = address.toLowerCase();
  return key === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' ? zeroAddress : key;
}

/** Match the reviewed LI.FI call to its own completion, even inside a relayer batch. */
export function receiveAsPayout(logs: readonly unknown[] | undefined, swap: {
  sourceChainId: number; destinationChainId: number; swapTarget: string; swapCalldata: string;
  recipient: string; outputToken: string;
}): string | undefined {
  if (!logs || swap.sourceChainId !== swap.destinationChainId) return;
  // The generic swap entry points take their bytes32 transaction ID first.
  const transactionId = swap.swapCalldata.slice(10, 74).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(transactionId)) return;
  let payout: string | undefined;
  for (const log of logs) {
    if (!log || typeof log !== 'object' || !('address' in log) || typeof log.address !== 'string'
      || log.address.toLowerCase() !== swap.swapTarget.toLowerCase()
      || !('topics' in log) || !Array.isArray(log.topics) || log.topics[1]?.toLowerCase?.() !== `0x${transactionId}`
      || !('data' in log) || typeof log.data !== 'string') continue;
    try {
      const { args } = decodeEventLog({ abi: [completed], data: log.data as Hex, topics: log.topics as [Hex, ...Hex[]] });
      if (args.receiver.toLowerCase() !== swap.recipient.toLowerCase() || assetKey(args.toAssetId) !== assetKey(swap.outputToken)) continue;
      if (payout !== undefined) return; // Ambiguous completion.
      payout = args.toAmount.toString();
    } catch { /* Other events from the same router are not payout evidence. */ }
  }
  return payout;
}
