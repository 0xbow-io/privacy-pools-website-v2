// The wallet already has a request open (EIP-1193 -32002).
//
// MetaMask answers a second request while its popup is still up with -32002,
// "Request of type 'wallet_requestPermissions' already pending for origin ...
// Please wait." viem wraps it (SwitchChainError, ResourceUnavailableRpcError),
// so the deposit toast read "An error occurred when attempting to switch
// chain ... Version: viem@..." and registration read "Your wallet could not
// send the transaction" (QA, Sepolia). Nothing failed: the user only has to
// deal with the popup first. Copy only, nothing is sent or retried.

export const WALLET_REQUEST_PENDING_MESSAGE =
  'Your wallet already has a request open. Finish or close it in your wallet, then try again.';

const PENDING_CODE = -32002;
/**
 * The same refusal as text: the wallet's own words, or viem's short message
 * for -32002 ("Requested resource not available"). For matchers that only
 * see `collectErrorText`, which drops the code.
 */
export const PENDING_TEXT = /already pending|already processing|Requested resource not available/i;

/** True when any error in the cause chain is the wallet's "request already pending". */
export function isWalletRequestPending(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; current && depth < 8; depth++) {
    if (typeof current === 'string') return PENDING_TEXT.test(current);
    const { code, message, details, cause } = current as {
      code?: unknown; message?: unknown; details?: unknown; cause?: unknown;
    };
    if (code === PENDING_CODE) return true;
    for (const text of [message, details]) {
      if (typeof text === 'string' && PENDING_TEXT.test(text)) return true;
    }
    current = cause;
  }
  return false;
}
