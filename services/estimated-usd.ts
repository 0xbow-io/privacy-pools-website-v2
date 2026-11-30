import { formatUsdPrecise } from './format-fiat';
/** Approximate display only: never a quote or an input to transaction math. */
export function estimatedUsdLabel(usd: number): string | null {
  if (!Number.isFinite(usd) || usd <= 0) return null;
  if (usd < 0.01) return '≈ <$0.01';
  return `≈ ${formatUsdPrecise(usd)}`;
}
