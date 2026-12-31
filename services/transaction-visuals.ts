import { type IconName } from '@/components/ui/app-icon';
import { Colors, PositiveColors } from '../constants/theme-data';

/**
 * How a transaction type looks wherever it is listed.
 *
 * One glyph per kind, all bare line/stroke icons so the set reads as one
 * family; direction and a per-action colour carry the meaning.
 *
 * Shared theme tokens keep the activity list consistent in light and dark.
 */
export type TransactionGlyph = IconName;

const TRANSACTION_TYPE_GLYPH: Partial<Record<string, TransactionGlyph>> = {
  Deposit: 'arrow-down',
  Withdrawal: 'arrow-up',
  'Transfer In': "arrows-left-right",
  'Transfer Out': "arrows-left-right",
  'Transfer In & registration': "arrows-left-right",
  // Account setup paid from the balance (DEV-574).
  'Gas for viewing key': "flame",
  'Account setup': "key",
  // A deposit made for someone else: money leaving the payer, like a withdrawal.
  'Deposit to recipient': 'arrow-up',
  // A private swap-send: money left this account.
  'Sent to another account': 'arrow-up',
  Transfer: "arrows-left-right",
  // A private swap: one pool's asset into another's.
  Swap: "arrows-up-down",
  Exit: "logout",
};

/** Reduce a directional type ("Transfer In/Out") to its base ("Transfer"). */
export function transactionBaseType(type: string): string {
  const cased = (type ?? '').charAt(0).toUpperCase() + (type ?? '').slice(1);
  if (cased === 'Deposit to recipient') return 'Withdrawal';
  if (cased === 'Deposit via swap' || type === 'v1 migration') return 'Deposit';
  if (cased === 'Withdrawal via swap' || cased === 'Sent to another account') return 'Withdrawal';
  return cased.startsWith('Transfer') ? 'Transfer' : cased;
}

export function transactionTypeGlyph(type: string, baseType?: string): TransactionGlyph {
  return (
    TRANSACTION_TYPE_GLYPH[type]
    ?? (baseType ? TRANSACTION_TYPE_GLYPH[baseType] : undefined)
    ?? 'circle'
  );
}

/**
 * Each action gets its own hue so the type reads by colour as well as glyph:
 * deposit yield-green, swap blue, transfer purple, exit red (the privacy forfeit),
 * withdrawal neutral.
 *
 * Transfer purple is bespoke — it is deliberately set apart from the app's
 * primary hue.
 */
const TRANSFER_TYPE_COLOR = { light: '#7730F2', dark: '#B59AFF' } as const;

export function transactionTypeColor(
  baseType: string,
  colors: { success: string; danger: string; textMuted: string },
  scheme: 'light' | 'dark',
): string {
  if (baseType === 'Deposit') return PositiveColors[scheme];
  if (baseType === 'Swap') return Colors[scheme].buttonAction;
  if (baseType === 'Transfer') return TRANSFER_TYPE_COLOR[scheme];
  if (baseType === 'Exit') return colors.danger;
  return colors.textMuted;
}
