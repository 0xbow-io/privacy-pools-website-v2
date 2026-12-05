import { useCompactPhoneLayout } from '@/hooks/use-window-layout';
import { ShareLinkDialog } from '@/components/ui/share-link-dialog';
import { useRouter } from 'expo-router';
import { TextField } from '@/components/ui/form-controls';
import { DialogButton } from '@/components/ui/dialog-button';
import { DialogDetail, DialogText } from '@/components/ui/dialog-typography';
import { DialogNotice } from '@/components/ui/dialog-notice';
import { AppIcon } from '@/components/ui/app-icon';
import { useCallback, useEffect, useState } from 'react';
import { ExplorerPrivacyHint } from '@/components/ui/explorer-privacy-hint';
import { Linking, Pressable, View } from 'react-native';
import { formatUnits } from 'viem';

import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { getChainConfig, getExplorerName, getExplorerTxUrl } from '@/config/chains';
import { formatTokenBalance, getTokenMetadata } from '@/config/tokens';
import { decodePartialViewingKey, decodePartialViewingKeyBatch, isBatchEncoded, verifyPartialViewingKey, decodeOriginProof, isOriginEncoded, verifyOriginProof, type PartialViewingKeyV1, type VerifyResult, type OriginProofV1, type OriginVerifyResult } from '@/services/audit-receipt';
import { isShareSymbol, tokenAmountLabel } from '@/services/share-display';
import { useShareRateBook, type ShareRateBook } from '@/hooks/use-share-rates';
import { shareRateKey } from '@/services/share-rates';
import { shareConversionAt, shareValueLabel, type TxPosition } from '@/services/share-rate-history';

type BatchEntry = { bundle: PartialViewingKeyV1; result: VerifyResult };
type OriginEntry = { proof: OriginProofV1; result: OriginVerifyResult };

type Phase = 'idle' | 'verifying' | 'done';

function amountText(
  book: ShareRateBook | null,
  chainId: number,
  tokenId: string,
  valueWei: bigint,
  at: TxPosition | null,
): string {
  const token = getTokenMetadata(tokenId, chainId);
  if (!isShareSymbol(token.symbol)) return tokenAmountLabel(formatUnits(valueWei, token.decimals), token.symbol);
  const series = book?.get(shareRateKey(chainId, tokenId));
  const conv = series ? shareConversionAt(series, at) : null;
  if (conv) return shareValueLabel(conv, valueWei);
  return tokenAmountLabel(formatTokenBalance(Number(formatUnits(valueWei, token.decimals)), token.symbol), token.symbol);
}

export function AuditVerifyView({ initialEncoded }: { initialEncoded?: string }) {
  const phone = useCompactPhoneLayout();
  const router = useRouter();
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];

  const [input, setInput] = useState(initialEncoded ?? '');
  const [phase, setPhase] = useState<Phase>('idle');
  const [bundle, setBundle] = useState<PartialViewingKeyV1 | null>(null);
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [batch, setBatch] = useState<BatchEntry[] | null>(null);
  const [origin, setOrigin] = useState<OriginEntry | null>(null);
  const rateBook = useShareRateBook();

  const reset = () => { setBundle(null); setResult(null); setBatch(null); setOrigin(null); };

  const run = useCallback(async (raw: string) => {
    // Proof of origin: a public withdrawal/exit linked to a note the prover
    // controls in that tx's lineage (not a proof of original deposit-ship).
    if (isOriginEncoded(raw)) {
      const decoded = decodeOriginProof(raw);
      if (!decoded) {
        reset();
        setDecodeError('Invalid proof of origin. Ask the sender for a fresh copy.');
        setPhase('done');
        return;
      }
      reset(); setDecodeError(null); setPhase('verifying');
      const res = await verifyOriginProof(decoded);
      setOrigin({ proof: decoded, result: res });
      setPhase('done');
      return;
    }

    // Batch bundle (accounting export): verify each entry, show a list.
    if (isBatchEncoded(raw)) {
      const decoded = decodePartialViewingKeyBatch(raw);
      if (!decoded) {
        setBundle(null); setResult(null); setBatch(null); setOrigin(null);
        setDecodeError('Invalid viewing-key bundle. Ask the sender for a fresh copy.');
        setPhase('done');
        return;
      }
      setDecodeError(null); setBundle(null); setResult(null); setBatch(null); setOrigin(null);
      setPhase('verifying');
      const results = await Promise.all(
        decoded.map(async (b) => ({ bundle: b, result: await verifyPartialViewingKey(b) })),
      );
      setBatch(results);
      setPhase('done');
      return;
    }

    const decoded = decodePartialViewingKey(raw);
    if (!decoded) {
      setBundle(null);
      setResult(null);
      setBatch(null);
      setOrigin(null);
      setDecodeError('Invalid partial viewing key. Ask the sender for a fresh copy.');
      setPhase('done');
      return;
    }
    setDecodeError(null);
    setBatch(null);
    setOrigin(null);
    setBundle(decoded);
    setResult(null);
    setPhase('verifying');
    const res = await verifyPartialViewingKey(decoded);
    setResult(res);
    setPhase('done');
  }, []);

  // Auto-verify when arriving from a link.
  useEffect(() => {
    // A deep link starts external proof verification, including its pending state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (initialEncoded) void run(initialEncoded);
  }, [initialEncoded, run]);

  const amountLabel = bundle
    ? amountText(rateBook, bundle.chainId, bundle.tokenId, BigInt(bundle.value), { timestampSec: result?.onChainTimestampSec })
    : null;
  const chainName = bundle ? getChainConfig(bundle.chainId)?.displayName ?? `Chain ${bundle.chainId}` : null;
  const dateLabel = result?.onChainTimestampSec
    ? new Date(result.onChainTimestampSec * 1000).toLocaleString()
    : null;

  const verified = result?.verified === true;

  return (
    <ShareLinkDialog title="Verify a payment"
      description={<>Confirm the amount, token and recipient of a transaction.{phone ? ' ' : '\n'}No wallet needed.</>}
      footer={<>
        <DialogButton onPress={() => router.replace('/')}>Back to Privacy Pools</DialogButton>
        <DialogButton variant="primary" onPress={() => void run(input)} disabled={phase === 'verifying' || !input.trim()}>
          {phase === 'verifying' ? 'Verifying…' : 'Verify'}
        </DialogButton>
      </>}>
      <View className="gap-[8px]">
        <DialogText weight="medium" tone="default">Partial viewing key</DialogText>
        <TextField comfortable accessibilityLabel="Partial viewing key"
          value={input}
          onChangeText={setInput}
          placeholder="Paste your viewing key"
          // nw-keep(data-color): placeholder color is a TextInput sink (theme token, no className path)
          placeholderTextColor={colors.textMuted}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          className="min-h-[120px]"
          // nw-keep(platform-css): textAlignVertical is not a css-interop-compatible property — the
          // [textAlignVertical:top] arbitrary class compiles to nothing on native, dropping
          // Android's multiline top alignment. Keep it as a plain style (same as passkey-spike).
          style={{ textAlignVertical: 'top' }}
        />
      </View>

      {decodeError ? (
        <DialogNotice tone="danger">
          <DialogText>{decodeError}</DialogText>
        </DialogNotice>
      ) : null}

      {origin ? <OriginResult entry={origin} rateBook={rateBook} colors={colors} /> : null}

      {batch ? (
        <View className="gap-[10px]">
          {(() => {
            const okCount = batch.filter((b) => b.result.verified).length;
            const allOk = okCount === batch.length;
            return (
              <DialogNotice tone={allOk ? 'success' : 'danger'}>
                <DialogText>
                  {`${okCount} of ${batch.length} verified onchain.`}
                </DialogText>
              </DialogNotice>
            );
          })()}
          {batch.map((entry, i) => <BatchRow key={`${entry.bundle.commitment}-${i}`} entry={entry} rateBook={rateBook} colors={colors} />)}
        </View>
      ) : null}

      {!batch && phase === 'done' && result && bundle ? (
        verified ? (
          <DialogNotice tone="success">
            <DialogText>
              Verified onchain.
              {result.sourceTxUnchecked
                ? ' The source transaction on the other network is unverified.'
                : ''}
            </DialogText>
          </DialogNotice>
        ) : (
          <DialogNotice tone="danger">
            <DialogText>
              {result.error
                ? result.error
                : !result.hashMatch
                  ? 'The key does not match its commitment.'
                  : 'Payment not found. Check the network or try again after settlement.'}
            </DialogText>
          </DialogNotice>
        )
      ) : null}

      {bundle ? (
        <View className="gap-[9px] rounded-control border border-border-light p-[12px]">
          <DialogDetail label="Amount" value={amountLabel ?? 'Unavailable'} emphasized={verified} />
          <DialogDetail
            label={bundle.kind === 'sent' ? 'Paid to' : 'Owner'}
            value={`${bundle.ownerAddress.slice(0, 6)}…${bundle.ownerAddress.slice(-4)}`}
          />
          <DialogDetail label="Network" value={chainName ?? 'Unknown network'} />
          {dateLabel ? <DialogDetail label="Date (onchain)" value={dateLabel} /> : null}
          <Pressable
            className="flex-row flex-wrap items-center justify-between gap-[12px]"
            onPress={() => bundle.txHash && Linking.openURL(getExplorerTxUrl(bundle.chainId, bundle.txHash))}
          >
            <DialogText tone="muted" weight="medium">Transaction</DialogText>
            <View className="flex-row shrink items-center gap-[6px]">
              <ExplorerPrivacyHint explorerName={getExplorerName(bundle.chainId)} />
              <DialogText tone="default" numberOfLines={1}>
                {`${bundle.txHash.slice(0, 10)}…${bundle.txHash.slice(-8)}`}
              </DialogText>
              {/* nw-keep(data-color): open-in-explorer glyph color (theme token) into the vector-icon sink */}
              <AppIcon name="external-link" size={13} color={colors.textSecondary} />
            </View>
          </Pressable>
          {bundle.memo ? <DialogDetail label="Memo" value={bundle.memo} /> : null}
        </View>
      ) : null}

      <DialogNotice>
        <DialogText>Privacy Pools checks that the details in the viewing key match the payment recorded onchain.</DialogText>
      </DialogNotice>
    </ShareLinkDialog>
  );
}

function BatchRow({ entry, rateBook, colors }: { entry: BatchEntry; rateBook: ShareRateBook | null; colors: (typeof Colors)['light'] }) {
  const { bundle, result } = entry;
  const amount = amountText(rateBook, bundle.chainId, bundle.tokenId, BigInt(bundle.value), { timestampSec: result.onChainTimestampSec });
  const ok = result.verified === true;
  return (
    <View className="flex-row items-center gap-[10px] rounded-control border border-border-light px-[12px] py-[10px]">
      {/* nw-keep(data-color): pass/fail status color (theme token or fixed) into the vector-icon sink */}
      <AppIcon name={ok ? "circle-check-filled" : "circle-x-filled"} size={18} color={ok ? colors.success : colors.danger} />
      <View className="flex-1 gap-[2px]">
        <DialogText tone="default" weight="semibold">{amount}</DialogText>
        <DialogText tone="muted" numberOfLines={1}>
          {bundle.memo ? `${bundle.memo} · ` : ''}{`${bundle.ownerAddress.slice(0, 6)}…${bundle.ownerAddress.slice(-4)}`}
        </DialogText>
      </View>
      <View className="flex-row items-center gap-[6px]">
<Pressable onPress={() => bundle.txHash && Linking.openURL(getExplorerTxUrl(bundle.chainId, bundle.txHash))}>
        {/* nw-keep(data-color): open-in-explorer glyph color (theme token) into the vector-icon sink */}
        <AppIcon name="external-link" size={15} color={colors.textSecondary} />
      </Pressable>
        <ExplorerPrivacyHint explorerName={getExplorerName(bundle.chainId)} />
      </View>
    </View>
  );
}

function OriginResult({ entry, rateBook, colors }: { entry: OriginEntry; rateBook: ShareRateBook | null; colors: (typeof Colors)['light'] }) {
  const { proof, result } = entry;
  const tokenId = proof.target.tokenId ?? proof.note.tokenId;
  // Only show an amount we actually verified onchain: for a withdrawal that's
  // the Transacted event's withdrawnValue. Exit amounts aren't re-fetched from
  // the event, so we don't display an unverified figure.
  const rawAmt = proof.target.type === 'withdraw' ? result.withdrawnValue : null;
  let amt: string | null = null;
  try {
    if (rawAmt) {
      const at = result.withdrawnBlock ? { block: BigInt(result.withdrawnBlock) } : null;
      amt = amountText(rateBook, proof.chainId, tokenId, BigInt(rawAmt), at);
    }
  } catch { amt = null; }
  const ok = result.verified;
  const label = proof.target.type === 'exit' ? 'Exit' : 'Withdrawal';

  const asp = result.aspStatus;
  const aspText = asp === 'approved' ? 'Approved'
    : asp === 'pending' ? 'Pending review'
    : asp === 'rejected' ? 'Rejected (flagged)'
    : asp === 'poi_required' ? 'Proof of Innocence required'
    : 'Unavailable';
  const aspColor = asp === 'approved' ? colors.success : asp === 'rejected' ? colors.danger : asp === 'poi_required' ? colors.warning : colors.textSecondary;
  const aspIcon = asp === 'approved' ? "shield-check-filled" : asp === 'rejected' ? "alert-circle-filled" : asp === 'poi_required' ? "alert-circle" : "help-circle";

  return (
    <>
      {ok ? (
        <DialogNotice tone="success">
          <DialogText>
            The sender controls a note linked to this {label.toLowerCase()}. The original depositor’s identity is unverified.
          </DialogText>
        </DialogNotice>
      ) : (
        <DialogNotice tone="danger">
          <DialogText>
            {result.error
              ?? (!result.noteOnChain
                ? 'The disclosed note was not found onchain.'
                : `Could not tie this ${label.toLowerCase()} to the disclosed note.`)}
          </DialogText>
        </DialogNotice>
      )}
      <View className="gap-[9px] rounded-control border border-border-light p-[12px]">
        <DialogDetail label={proof.target.type === 'exit' ? 'Exit' : 'Withdrawal'} value={amt ?? (proof.target.type === 'exit' ? 'Exit transaction' : 'Withdrawal transaction')} emphasized={ok} />
        {ok ? (
          <View className="flex-row flex-wrap items-center justify-between gap-[12px]">
            <DialogText tone="muted" weight="medium">ASP status</DialogText>
            <View className="flex-row shrink items-center gap-[6px]">
              {/* nw-keep(data-color): ASP-status color (theme token or fixed) into the vector-icon sink */}
              <AppIcon name={aspIcon} size={14} color={aspColor} />
              {/* nw-keep(data-color): ASP-status text color is a runtime token/fixed value, not a class token */}
              <DialogText weight="medium" style={{ color: aspColor }}>{aspText}</DialogText>
            </View>
          </View>
        ) : null}
        {proof.target.recipient ? (
          <DialogDetail label="Paid to" value={`${proof.target.recipient.slice(0, 6)}…${proof.target.recipient.slice(-4)}`} />
        ) : null}
        <Pressable
          className="flex-row flex-wrap items-center justify-between gap-[12px]"
          onPress={() => proof.target.txHash && Linking.openURL(getExplorerTxUrl(proof.chainId, proof.target.txHash))}
        >
          <DialogText tone="muted" weight="medium">Transaction</DialogText>
          <View className="flex-row shrink items-center gap-[6px]">
            <ExplorerPrivacyHint explorerName={getExplorerName(proof.chainId)} />
            <DialogText tone="default" numberOfLines={1}>
              {`${proof.target.txHash.slice(0, 10)}…${proof.target.txHash.slice(-8)}`}
            </DialogText>
            {/* nw-keep(data-color): open-in-explorer glyph color (theme token) into the vector-icon sink */}
            <AppIcon name="external-link" size={13} color={colors.textSecondary} />
          </View>
        </Pressable>
        {proof.memo ? <DialogDetail label="Memo" value={proof.memo} /> : null}
      </View>
    </>
  );
}
