import { FigureText } from '@/components/ui/share-figure';
import { DialogText } from '@/components/ui/dialog-typography';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { AppIcon } from '@/components/ui/app-icon';
import { formatUnits } from 'viem';
// RULE (Pat 2026-10-21): underlying is DISPLAY ONLY. All maths, MAX,
// amounts, validation, quotes, relayer and on-chain values stay in shares
// (exact strings/bigints). Never convert an amount to underlying and back,
// never feed a displayed underlying figure into an operation.
// Display headlines use underlying through shareBalanceDisplay; shares appear
// only in the (i) hint, in fields labelled with the share symbol, or while the
// rate is unknown. Never print a share count under the underlying symbol.
import { useBalanceDisplay } from '@/hooks/use-balance-display';

import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { View } from 'react-native';
import { ReceiptQr, ReceiptCopy } from '@/components/ui/receipt-share';

import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { getTokenMetadata } from '@/config/tokens';
import { encodePartialViewingKey, encodePartialViewingKeyBatch, buildVerifyUrl, type PartialViewingKeyV1 } from '@/services/audit-receipt';

type AuditExportModalContextType = {
  /** One key per note — a multi-lineage transfer discloses several bundles
   *  in a single batch-encoded receipt. */
  openAuditExport: (bundle: PartialViewingKeyV1 | PartialViewingKeyV1[]) => void;
  closeAuditExport: () => void;
};

const AuditExportModalContext = createContext<AuditExportModalContextType>({
  openAuditExport: () => {},
  closeAuditExport: () => {},
});

export function useAuditExport() {
  return useContext(AuditExportModalContext);
}

function shortHex(value: string, lead = 6, tail = 4): string {
  if (!value) return '';
  if (value.length <= lead + tail + 2) return value;
  return `${value.slice(0, lead)}…${value.slice(-tail)}`;
}

export function AuditExportModalProvider({ children }: { children: React.ReactNode }) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];

  const [bundles, setBundles] = useState<PartialViewingKeyV1[] | null>(null);
  const [copied, setCopied] = useState<'key' | 'link' | null>(null);

  const openAuditExport = useCallback((b: PartialViewingKeyV1 | PartialViewingKeyV1[]) => {
    setCopied(null);
    const list = Array.isArray(b) ? b : [b];
    setBundles(list.length > 0 ? list : null);
  }, []);
  const closeAuditExport = useCallback(() => setBundles(null), []);

  const ctx = useMemo(() => ({ openAuditExport, closeAuditExport }), [openAuditExport, closeAuditExport]);

  // First bundle drives the summary rows (all bundles of one receipt share
  // tx/recipient/token); the encoding carries EVERY bundle so each note's key
  // verifies against its own commitment.
  const bundle = bundles?.[0] ?? null;
  const encoded = bundles && bundles.length > 0
    ? (bundles.length > 1 ? encodePartialViewingKeyBatch(bundles) : encodePartialViewingKey(bundles[0]))
    : '';
  const verifyUrl = bundle ? buildVerifyUrl(encoded) : '';

  const balanceDisplay = useBalanceDisplay();
  const amountLabel = useMemo(() => {
    if (!bundles || bundles.length === 0) return '';
    const first = bundles[0];
    const meta = getTokenMetadata(first.tokenId, first.chainId);
    const decimals = meta.decimals ?? 18;
    const total = bundles.reduce((sum, b) => sum + BigInt(b.value), 0n);
    return balanceDisplay(formatUnits(total, decimals), meta.symbol, first.chainId, first.tokenId).text;
  }, [bundles, balanceDisplay]);

  const copy = useCallback(async (text: string, which: 'key' | 'link') => {
    try {
      const Clipboard = await import('expo-clipboard');
      await Clipboard.setStringAsync(text);
      setCopied(which);
      setTimeout(() => setCopied((c) => (c === which ? null : c)), 1800);
    } catch {
      // ignore
    }
  }, []);

  return (
    <AuditExportModalContext.Provider value={ctx}>
      {children}
      <UtilityDialog visible={!!bundles} onClose={closeAuditExport} dismissOnBackdrop title="Partial viewing key">
              <DialogText tone="muted">
                {bundle?.kind === 'sent'
                  ? 'Proof of a payment you sent. Share it with an auditor. They can verify the amount, token and recipient on-chain without seeing any of your other transactions.'
                  : 'Proof of a note you hold. Share it with an auditor. They can verify the amount and token on-chain without seeing any of your other transactions.'}
              </DialogText>

              {/* Summary */}
              <View className="gap-[8px] rounded-control border border-border-light p-[12px]">
                <Row label="Amount" value={amountLabel} />
                <Row
                  label={bundle?.kind === 'sent' ? 'To' : 'Owner'}
                  value={shortHex(bundle?.ownerAddress ?? '')}
                />
                <Row label="Tx" value={shortHex(bundle?.txHash ?? '', 10, 8)} />
              </View>

              <ReceiptQr value={verifyUrl} />
              <ReceiptCopy label="Verification link" value={verifyUrl} copied={copied === 'link'} onCopy={() => { void copy(verifyUrl, 'link'); }} />
              <ReceiptCopy label="Partial viewing key" value={encoded} copied={copied === 'key'} onCopy={() => { void copy(encoded, 'key'); }} />

              <View className="flex-row items-start gap-[8px] rounded-control bg-background-secondary p-[10px]">
                {/* nw-keep(data-color): lock glyph color is the text-muted theme token into the vector-icon sink */}
                <AppIcon name="lock" size={14} color={colors.textMuted} />
                <DialogText tone="muted" className="flex-1">
                  This key reveals only this one transaction, nothing else in your account.
                </DialogText>
              </View>
      </UtilityDialog>
    </AuditExportModalContext.Provider>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <View className="flex-row items-start justify-between gap-[12px]">
    <DialogText>{label}</DialogText>
    <DialogText tone="default" weight="medium" className="min-w-0 shrink text-right"><FigureText text={value} /></DialogText>
  </View>;
}
