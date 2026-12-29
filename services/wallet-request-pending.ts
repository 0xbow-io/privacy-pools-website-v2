// The wallet already has a request open (EIP-1193 -32002).
//
// MetaMask answers a second request while its popup is still up with -32002,
// "Request of type 'wallet_requestPermissions' already pending for origin ...
// Please wait." viem wraps it (SwitchChainError, ResourceUnavailableRpcError),
// so the deposit toast read "An error occurred when attempting to switch
// chain ... Version: viem@..." and registration read "Your wallet could not
// send the transaction" (QA, Sepolia). Nothing failed: the user only has to
// deal with the popup first. Copy only, nothing is sent or retried.
//
// -32002 alone is NOT enough: it is EIP-1474 "resource unavailable", and a
// public RPC node can return it on a read or a receipt poll (review of #189).
// Only the wallet's own words, or -32002 under viem's SwitchChainError (a
// wallet_switchEthereumChain request, which only the wallet answers), count.

export const WALLET_REQUEST_PENDING_MESSAGE =
  'Your wallet already has a request open. Finish or close it in your wallet, then try again.';

/**
 * The wallet's own sentences: MetaMask "Request of type '...' already pending
 * for origin ...", and "Already processing eth_requestAccounts. Please wait."
 * For matchers that only see `collectErrorText`, which drops the code.
 */
export const PENDING_TEXT = /Request of type '[^']*' already pending|already pending for origin|Already processing [\w.]+\. Please wait/i;

const PENDING_CODE = -32002;

type ErrorLink = { code?: unknown; name?: unknown; message?: unknown; details?: unknown; cause?: unknown };

/** True when the cause chain is the wallet's "request already pending". */
export function isWalletRequestPending(err: unknown): boolean {
  let current: unknown = err;
  let underSwitchChain = false;
  for (let depth = 0; current && depth < 8; depth++) {
    if (typeof current === 'string') return PENDING_TEXT.test(current);
    const { code, name, message, details, cause } = current as ErrorLink;
    if (name === 'SwitchChainError') underSwitchChain = true;
    if (code === PENDING_CODE && underSwitchChain) return true;
    for (const text of [message, details]) {
      if (typeof text === 'string' && PENDING_TEXT.test(text)) return true;
    }
    current = cause;
  }
  return false;
}

/**
 * The line for a deposit failure, or null to fall through to the existing
 * handling. Never after broadcast: the tx may still land, and "try again"
 * there could deposit twice (review of #189).
 */
export function walletRequestPendingCopy(
  err: unknown,
  state: { broadcast: boolean; approvalSent: boolean },
): string | null {
  if (state.broadcast || !isWalletRequestPending(err)) return null;
  return state.approvalSent
    ? `${WALLET_REQUEST_PENDING_MESSAGE} The approval before it already mined and cost gas.`
    : WALLET_REQUEST_PENDING_MESSAGE;
}
