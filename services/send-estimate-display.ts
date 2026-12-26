/**
 * What the Send form's "Estimated recipient amount" card may show.
 *
 * QA on prod (2026-12-16): the hub's Send field read 0 ETH while the card
 * still showed 111.01 USDC from an earlier entry. The estimate belongs to the
 * amount being sent, so with no amount there is no estimate to show.
 */

export type SwapEstimateStatus = 'idle' | 'loading' | 'ok' | 'none';

/**
 * The swap-send card figure. An empty, zero or unparseable amount shows '0',
 * like every other tab's empty receive card. Otherwise only a finished quote
 * for the current amount and pair is shown (the preview hook returns 'loading'
 * or 'idle' until a fresh one exists).
 */
export function swapSendEstimateFigure(args: {
  amountWei: bigint;
  status: SwapEstimateStatus;
  text: string | null;
}): string | null {
  if (args.amountWei <= 0n) return '0';
  if (args.status === 'loading') return '…';
  if (args.status === 'none') return 'Unavailable';
  return args.status === 'ok' ? args.text : null;
}

/**
 * Whether the hub must hand an emptied Send field to the inline transfer form.
 *
 * The hub owns the visible amount inline and the form keeps its own copy.
 * Typing pushes every keystroke, but some paths empty the hub's copy without a
 * push (an asset handed over from another screen, a settled flow). The form then
 * keeps quoting and validating an amount nobody sees. Only a CLEAR is handed
 * down here: it releases the old figure and never starts a new quote.
 */
export function shouldReleaseInlineSendAmount(args: {
  previousHubAmount: string;
  hubAmount: string;
  formAmount: string;
  formEditing: boolean;
}): boolean {
  if (args.hubAmount !== '' || args.previousHubAmount === '') return false;
  return args.formEditing && args.formAmount !== '';
}
