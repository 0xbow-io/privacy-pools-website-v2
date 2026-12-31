import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { formatUnits, isAddress, isAddressEqual, zeroAddress, type Address } from 'viem';
import { useAccount, usePublicClient } from 'wagmi';

import { useKeystoreRegistrationModal } from '@/components/keystore-registration-modal-provider';
import { ownRegistrationRefusal } from '@/services/keystore-identity-status';
import { recordOwnAction } from '@/services/own-actions-store';
import { OneStepRefusal } from '@/services/v1-move/one-step-deposit';
import { withdrawalOf } from '@/services/v1-move/history';
import { keepOneStepNote, type NoteStore } from '@/services/v1-move/one-step-note';
import { ethAtLeast } from '@/services/v1-move/migrator';
import { useOwnMoveReceipts } from '@/hooks/use-own-move-receipt';
import { useDepositModal } from '@/components/deposit-modal-provider';
import { ShieldToChoice, type ShieldToKind } from '@/components/move-from-v1-shield-to';
import { ActionNotice, ActionNoticeText } from '@/components/ui/dialog-notice';
import { DialogButton } from '@/components/ui/dialog-button';
import { AppIcon } from '@/components/ui/app-icon';
import { FlowProgress, FlowSteps } from '@/components/ui/flow-progress';
import { FieldFeedback, RecipientField, TextField } from '@/components/ui/form-controls';
import { SummaryRow } from '@/components/ui/modal-parts';
import { OperationSummary, SummaryDetails } from '@/components/ui/operation-summary';
import { TokenNetworkIcon } from '@/components/ui/token-network-icon';
import { SupportingText, transactionValueType } from '@/components/ui/typography';
import { useTheme } from '@/components/theme-provider';
import { useSeedDerivationModal } from '@/components/seed-derivation-modal-provider';
import { useWalletConnectModal } from '@/components/wallet-connect-modal-provider';
import { getChainConfig } from '@/config/chains';
import { V1_URL } from '@/config/site-urls';
import { V1_NOT_HERE, V1_ONE_STEP_CHAIN_ID, V1_POOLS, v1PoolOf, type V1Symbol } from '@/config/v1-move';
import { Colors } from '@/constants/theme';
import { useChainRouter } from '@/hooks/use-chain-router';
import { useRequireConnection } from '@/hooks/use-require-connection';
import { usePoolSession } from '@/hooks/use-pool-session';
import { useOneTimeShield, type OneTimeKeys } from '@/hooks/use-one-time-shield';
import { useApprovedMoves } from '@/hooks/use-approved-moves';
import { useV1ShieldTo } from '@/hooks/use-v1-shield-to';
import { usePendingMoves, useV1Move, type DirectSession, type OneStepAnswer, type V1Review, type V1Source, type V1Unread } from '@/hooks/use-v1-move';
import { displayTokenSymbol } from '@/services/share-display';
import { formatTokenBalanceDown } from '@/services/token-format';
import { readMoveAmount, type MoveAmount } from '@/services/v1-move/amount';
import { rareAmount, type RareAmount } from '@/services/v1-move/common-amount';
import { readAccountAddress, type ShieldTo } from '@/services/v1-move/shield-to';
import type { V1PublicState } from '@/services/v1-move/feed';
import { isNativeSymbol } from '@/services/v1-move/one-time';
import { PENDING_MOVE_LIMIT_MS, type PendingMove } from '@/services/v1-move/pending';
import { dropPendingMove, putPendingMove } from '@/services/v1-move/pending-store';
import { v1MoveChains, v1PoolPaused } from '@/services/v1-move/public-feed';
import { moveSteps, type MoveStage } from '@/services/v1-move/steps';
import type { V1Deposit } from '@/services/v1-move/types';
import type { V1SeedVersion } from '@/services/v1-move/wallet-seed';
import { nativeDepositGasReserveWei } from '@/services/wallet-tx-fees';

type OfPool = { chainId: number; symbol: V1Symbol };
const amountText = (value: bigint, of: OfPool) =>
  `${formatTokenBalanceDown(formatUnits(value, v1PoolOf(of).decimals), of.symbol)} ${displayTokenSymbol(of.symbol)}`;
const chainName = (chainId: number) => getChainConfig(chainId)?.displayName ?? `chain ${chainId}`;
const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

export function MoveFromV1() {
  const move = useV1Move();
  const pending = usePendingMoves();
  const { address } = useAccount();
  const [picked, setPicked] = useState<readonly number[]>([]);
  const [wantsDirect, setWantsDirect] = useState(true);
  const prepareSession = useDirectSession();
  const settled = useOwnMoveReceipts(pending);
  const chosen = move.deposits.filter((d) => picked.includes(d.id));
  const { sessionAddress } = usePoolSession();
  const shieldTo = useV1ShieldTo(move);
  const [kind, setKind] = useState<ShieldToKind>('mine');
  const [account, setAccount] = useState('');
  /** Null for all of it. Only one deposit at a time can be split. */
  const [typedAmount, setTypedAmount] = useState<string | null>(null);
  const single = chosen.length === 1 ? chosen[0] : null;
  const part = single ? readMoveAmount(typedAmount, single.value, v1PoolOf(single).decimals) : null;
  const amount = part?.ok ? part.amount : undefined;
  const pick = (ids: readonly number[]) => { move.clearError(); setTypedAmount(null); setPicked(ids); };
  const other = readAccountAddress(account);
  const minimumOf = (of: V1Deposit) => move.views[of.chainId]?.data?.terms?.[of.symbol]?.minimum ?? null;
  const rareOf = (of: V1Deposit, moved: bigint) => rareAmount(move.views[of.chainId]?.data?.pools, {
    chainId: of.chainId, symbol: of.symbol, balance: of.value, amount: moved, minimum: minimumOf(of),
  });
  /** The account comes first: nothing is quoted for one that cannot take it. */
  const withAccount = async (start: (to?: ShieldTo) => Promise<void>) => {
    if (kind === 'mine') { void start(); return; }
    const chains = chosen.map((d) => d.chainId);
    const to = kind === 'v1-key' ? await shieldTo.prepareV1Key(chains) : other && await shieldTo.prepareOther(other, chains);
    if (to) void start(to);
  };
  const busy = move.phase === 'quoting' ? move.progress : shieldTo.progress;
  const blocked = (kind === 'other' && !other) || part?.ok === false;
  const choose = (next: boolean) => { move.clearError(); setWantsDirect(next); };
  // Only Ethereum has the contract. Elsewhere there is one way, and nothing to choose.
  const migrator = move.views[V1_ONE_STEP_CHAIN_ID]?.data?.migrator ?? null;
  const onEthereum = chosen.filter((d) => d.chainId === V1_ONE_STEP_CHAIN_ID).length;
  const oneStep = migrator?.deployed === true && chosen.length > 0 && onEthereum === chosen.length;
  // One step wherever it can be. The other way is the user's choice.
  const direct = oneStep && wantsDirect;
  // A move in one step is its own shield, and the feed says which transaction it was.
  const approved = useApprovedMoves(useMemo(() => pending.map((one) => {
    const tx = one.recipient === null ? withdrawalOf(move.views[one.chainId]?.data?.pools ?? [], one.published)?.transactionHash : undefined;
    return tx ? { ...one, shieldTx: tx as `0x${string}` } : one;
  }), [pending, move.views]));
  const sent = pending.map((one) => {
    const data = move.views[one.chainId]?.data ?? null;
    return { one, data, stage: stageOf(one, data, one.hash ? settled[one.hash] : undefined, approved.has(one.published)) };
  });
  const nowDirect = move.review ? move.review.items[0]?.recipient === null : chosen.length > 0 ? direct : pending.length > 0;
  const { steps, detail } = moveSteps({
    phase: move.phase, sending: move.sending, stages: sent.map(({ stage }) => stage),
    direct: nowDirect && pending.every((one) => one.recipient === null),
    wallet: move.phase === 'moving' ? move.review?.own !== undefined : sent.some(({ one, stage }) => stage === 'waiting' && one.sender !== undefined && !one.hash),
  });
  // The ones still to be withdrawn count too, so the total holds from the first to the last.
  const total = move.phase === 'moving' ? Math.max(move.expected, sent.length) : sent.length;
  const shielded = sent.filter(({ stage }) => stage === 'shielded' || stage === 'approved').length;
  // What needs the user first, then what is on its way, then what is finished.
  const order: MoveStage[] = ['landed', 'expired', 'waiting', 'shielded', 'approved'];
  const cards = [...sent].sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage));
  // Money that is out of v1 and not in here has the page to itself, until the user asks for the rest.
  const landed = sent.some(({ stage }) => stage === 'landed');
  const [more, setMore] = useState(false);
  const resting = landed && !more && (move.phase === 'phrase' || move.phase === 'list');
  const current = move.phase === 'moving' ? move.review?.items[0] : undefined;
  const signedIn = move.phase !== 'phrase' && move.phase !== 'opening';
  const paused = V1_POOLS.filter((pool) => v1MoveChains().some(({ id }) => id === pool.chainId)).every(v1PoolPaused);

  const renderCard = ({ one, stage, data }: (typeof sent)[number]) => (
    <PendingCard key={String(one.published)} pending={one} stage={stage} data={data} onRetry={move.forget}
      reopen={signedIn ? shieldTo : null} keys={signedIn ? move.oneTime : null} />
  );

  return (
    <View className="gap-[16px]" testID="move-from-v1">
      {landed && cards.filter(({ stage }) => stage === 'landed').map((card) => renderCard(card))}
      <FlowSteps testID="v1-steps" steps={steps} activeDetail={detail} />
      {total > 1 && <SupportingText testID="v1-count">{shielded} of {total} deposits shielded.</SupportingText>}
      {current && <SupportingText testID="v1-now">Now: {amountText(current.amount, current.deposit)} on {chainName(current.deposit.chainId)}.</SupportingText>}
      {move.phase === 'moving' && <FlowProgress message={move.progress} />}
      {cards.filter(({ stage }) => stage !== 'landed').map((card) => renderCard(card))}
      {/* Nothing leaves v1 while there is nowhere here for it to go. */}
      {resting ? (
        <DialogButton testID="v1-more" onPress={() => setMore(true)}>{signedIn ? 'Migrate more deposits' : 'Sign in to v1'}</DialogButton>
      ) : paused ? (
        <ActionNotice tone="warning"><ActionNoticeText testID="v1-paused">Deposits are paused right now. Your v1 deposits stay where they are.</ActionNoticeText></ActionNotice>
      ) : (
        <>
          {move.phase === 'phrase' && (
            <SignIn error={move.error} walletError={move.signInError} signing={move.signing} offline={move.feedFailed}
              onWallet={() => { void move.signIn('v2'); }} onCancel={move.cancelSignIn} onPhrase={(phrase) => { void move.open(phrase); }} />
          )}
          {move.phase === 'opening' && <FlowProgress message={move.feedFailed ? 'Could not read v1. Retrying' : 'Finding your deposits'} />}
          {(move.phase === 'list' || move.phase === 'quoting') && (
            <>
              <DepositList deposits={move.deposits} minimumOf={minimumOf} source={move.source} needsKeyUpdate={move.needsKeyUpdate} unread={move.unread} picked={picked}
                busy={move.phase === 'quoting'} onPick={pick} />
              {single && part && (
                <AmountChoice deposit={single} typed={typedAmount} part={part} busy={busy !== null}
                  minimum={minimumOf(single)} rare={amount === undefined ? null : rareOf(single, amount)} onTyped={setTypedAmount} />
              )}
              {chosen.length > 0 && (
                <ShieldToChoice kind={kind} typed={account} mine={(sessionAddress ?? address ?? null) as Address | null}
                  busy={busy !== null}
                  onKind={(next) => { shieldTo.clearError(); setKind(next); }} onTyped={(next) => { shieldTo.clearError(); setAccount(next); }} />
              )}
              {direct && (
                <DirectStart count={chosen.length} kind={kind} busy={busy} blocked={blocked} error={shieldTo.error ?? move.error} answer={move.oneStepAnswer}
                  onContinue={() => { void withAccount((to) => move.quote(chosen, null, to, amount)); }} onOwn={() => { void withAccount((to) => move.quoteOwn(chosen, to, amount)); }} onOther={() => choose(false)} />
              )}
              {!direct && migrator?.deployed && onEthereum > 0 && onEthereum < chosen.length && (
                <SupportingText testID="v1-mixed">Shielding in one step works for Ethereum only. Pick those on their own to use it.</SupportingText>
              )}
              {chosen.length > 0 && !direct && (
                <Destination deposits={chosen} wallet={address} v1Wallet={move.source === 'phrase' ? null : move.source.address}
                  busy={busy} blocked={blocked} error={shieldTo.error ?? move.error} onContinue={(recipient) => { void withAccount((to) => move.quote(chosen, recipient ?? 'one-time', to, amount)); }}
                  onDirect={oneStep ? () => choose(true) : undefined} />
              )}
              {chosen.length === 0 && (
                <>
                  {shieldTo.error && <FieldFeedback>{shieldTo.error}</FieldFeedback>}
                  <DialogButton testID="v1-key-again" disabled={shieldTo.progress !== null} onPress={() => { void shieldTo.reopenV1Key(); }}>
                    {shieldTo.progress ?? 'Open my v1 key account'}
                  </DialogButton>
                </>
              )}
              <OtherSignIn source={move.source} wallet={address} empty={move.deposits.length === 0} signing={move.signing} error={move.signInError}
                disabled={move.phase === 'quoting'} onSignIn={(version) => { pick([]); void move.signIn(version); }} />
              <DialogButton testID="v1-other-account" onPress={() => { pick([]); move.forget(); }}>Use another v1 account</DialogButton>
            </>
          )}
          {move.phase === 'review' && move.review && (
            <Review review={move.review} minimumOf={minimumOf} rareOf={rareOf}
              error={move.error} onBack={move.back} onConfirm={() => { void move.confirm(prepareSession); }} />
          )}
        </>
      )}
    </View>
  );
}

/** v1's two ways in: its wallet sign-in and the recovery phrase. */
function SignIn({ error, walletError, signing, offline, onWallet, onCancel, onPhrase }: {
  error: string | null; walletError: string | null; signing: boolean; offline: boolean;
  onWallet: () => void; onCancel: () => void; onPhrase: (phrase: string) => void;
}) {
  const ensureConnected = useRequireConnection();
  const [phrase, setPhrase] = useState('');
  const words = phrase.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const submit = () => {
    setPhrase('');
    onPhrase(words.join(' '));
  };
  return (
    <View className="gap-[12px]">
      <SupportingText>Sign in as you did on v1.</SupportingText>
      <DialogButton variant={words.length > 0 ? 'secondary' : 'primary'} testID="v1-wallet" disabled={signing}
        onPress={() => { if (ensureConnected()) onWallet(); }}>
        {signing ? 'Confirm in your wallet' : 'Continue with wallet'}
      </DialogButton>
      {signing && <DialogButton testID="v1-wallet-cancel" onPress={onCancel}>Cancel</DialogButton>}
      {walletError && <FieldFeedback testID="v1-wallet-error">{walletError}</FieldFeedback>}
      <SupportingText>Or enter your recovery phrase. It stays in this tab and is never saved or sent.</SupportingText>
      <SupportingText testID="v1-ambire">Deposited inside Ambire? Use the phrase of that Ambire wallet. It also controls everything else in that wallet.</SupportingText>
      <TextField
        testID="v1-phrase" accessibilityLabel="v1 recovery phrase" placeholder="Recovery phrase"
        value={phrase} onChangeText={setPhrase} multiline numberOfLines={3} className="min-h-[88px]" comfortable
        // A browser's own spell check or autofill can send or keep what is typed.
        autoComplete="off" autoCorrect={false} autoCapitalize="none" spellCheck={false}
      />
      {error && <FieldFeedback>{error}</FieldFeedback>}
      {offline && !error && <FieldFeedback tone="warning">Could not read v1. Retrying.</FieldFeedback>}
      <DialogButton variant="primary" testID="v1-find" disabled={words.length < 12} onPress={submit}>Find deposits</DialogButton>
    </View>
  );
}

/**
 * The older sign-in opens a different v1 account from the same wallet, so it is
 * always offered after the current one. A newly connected wallet starts again.
 */
function OtherSignIn({ source, wallet, empty, signing, error, disabled, onSignIn }: {
  source: V1Source; wallet: Address | undefined; empty: boolean; signing: boolean; error: string | null; disabled: boolean;
  onSignIn: (version: V1SeedVersion) => void;
}) {
  if (source === 'phrase' || !wallet) return null;
  const sameWallet = isAddressEqual(wallet, source.address);
  const legacyLeft = sameWallet && source.version === 'v2';
  const label = legacyLeft ? 'Legacy wallet sign-in (12-word)' : `Sign in to v1 with ${shortAddress(wallet)}`;
  return (
    <>
      {empty && sameWallet && (
        <SupportingText>{legacyLeft ? 'Older v1 accounts use the legacy sign-in. ' : ''}To try another wallet, connect it here.</SupportingText>
      )}
      {error && <FieldFeedback testID="v1-wallet-error">{error}</FieldFeedback>}
      {(legacyLeft || !sameWallet) && (
        <DialogButton variant={empty ? 'primary' : 'secondary'} testID={legacyLeft ? 'v1-legacy' : 'v1-new-wallet'} disabled={disabled || signing}
          onPress={() => onSignIn(legacyLeft ? 'v1' : 'v2')}>
          {signing ? 'Confirm in your wallet' : label}
        </DialogButton>
      )}
    </>
  );
}

/**
 * Where a sent move stands, judged on the feed's own reads. `settledAt` is the block of the
 * user's own transaction, once known.
 */
function stageOf(move: PendingMove, data: V1PublicState | null, settledAt: bigint | undefined, approved: boolean): MoveStage {
  const shielded = approved ? 'approved' : 'shielded';
  if (move.shielded) return shielded;
  if (data && withdrawalOf(data.pools, move.published)) return move.recipient === null ? shielded : 'landed';
  // Our own wallet's transaction can still land however late it is. It failed only once it, or
  // the one that replaced it, is in a block that the pools' history covers without the move.
  if (move.sender) return settledAt !== undefined && data !== null && data.block >= settledAt ? 'expired' : 'waiting';
  return isLate(move, data) ? 'expired' : 'waiting';
}
const isLate = (move: PendingMove, data: V1PublicState | null) => data !== null && data.readAt - move.startedAt > PENDING_MOVE_LIMIT_MS;

function emptyText(source: V1Source): string {
  if (source === 'phrase') return 'No v1 deposits left for this phrase.';
  return `No v1 deposits left for ${shortAddress(source.address)}${source.version === 'v1' ? ' with the legacy sign-in' : ''}.`;
}

/** `minimum` is null while the terms are unread, and then the review still checks it. */
const closedReason = (deposit: V1Deposit, minimum: bigint | null): string | null =>
  !deposit.approved ? 'Under review or declined on v1' : v1PoolPaused(v1PoolOf(deposit)) ? 'Deposits paused here'
    : minimum !== null && deposit.value < minimum ? `Too small, the minimum is ${amountText(minimum, deposit)}` : null;

function DepositList({ deposits, minimumOf, source, needsKeyUpdate, unread, picked, busy, onPick }: {
  deposits: V1Deposit[]; minimumOf: (of: V1Deposit) => bigint | null; source: V1Source; needsKeyUpdate: number; unread: V1Unread[]; picked: readonly number[]; busy: boolean;
  onPick: (ids: readonly number[]) => void;
}) {
  const reading = unread.filter((chain) => !chain.failed).map((chain) => chainName(chain.chainId)).join(', ');
  const failed = unread.filter((chain) => chain.failed).map((chain) => chainName(chain.chainId)).join(', ');
  const open = deposits.filter((deposit) => closedReason(deposit, minimumOf(deposit)) === null);
  // nw-keep(data-color): AppIcon receives the theme ink for a picked or an open deposit.
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const all = open.length > 0 && open.every((deposit) => picked.includes(deposit.id));
  const closed = deposits.length - open.length;
  return (
    <View className="gap-[8px]">
      {deposits.length === 0 && unread.length === 0 && <SupportingText testID="v1-empty">{emptyText(source)}</SupportingText>}
      {open.length > 1 && (
        <DialogButton testID="v1-all" disabled={busy} onPress={() => onPick(all ? [] : open.map((deposit) => deposit.id))}>
          {all ? 'Clear' : `Migrate all ${open.length}`}
        </DialogButton>
      )}
      {deposits.map((deposit) => {
        const reason = closedReason(deposit, minimumOf(deposit));
        const checked = picked.includes(deposit.id);
        const disabled = reason !== null || busy;
        return (
        <Pressable key={deposit.id} testID={`v1-deposit-${deposit.chainId}-${deposit.symbol}`} disabled={disabled}
          accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} aria-checked={checked}
          onPress={() => onPick(checked ? picked.filter((id) => id !== deposit.id) : [...picked, deposit.id])}
          className={`interaction-control min-h-[56px] flex-row items-center gap-[12px] rounded-control border px-[14px] py-[10px] ${checked ? 'border-control-border bg-control-surface' : 'border-border-light bg-transparent'}`}>
          <TokenNetworkIcon symbol={deposit.symbol} size={28} chainId={deposit.chainId} />
          <View className="flex-1">
            <Text className={`${transactionValueType} ${reason ? 'text-text-muted' : ''}`}>{amountText(deposit.value, deposit)}</Text>
            <SupportingText size="small">{chainName(deposit.chainId)}{reason ? `. ${reason}` : ''}</SupportingText>
          </View>
          {!reason && <AppIcon name={checked ? 'circle-check-filled' : 'circle'} size={20} color={checked ? colors.success : colors.textMuted} />}
        </Pressable>
        );
      })}
      {closed > 0 && <SupportingText testID="v1-closed">What cannot migrate yet stays in v1. Its status is there.</SupportingText>}
      {reading !== '' && <SupportingText testID="v1-reading">Still reading {reading}.</SupportingText>}
      {failed !== '' && (
        <FieldFeedback testID="v1-unread" tone="warning">Could not read {failed}. Deposits there are not shown. Retrying.</FieldFeedback>
      )}
      {needsKeyUpdate > 0 && (
        <ActionNotice tone="warning">
          <ActionNoticeText>
            {needsKeyUpdate === 1 ? '1 more deposit needs' : `${needsKeyUpdate} more deposits need`} an update on v1 first. Open this account on v1.privacypools.com.
          </ActionNoticeText>
        </ActionNotice>
      )}
      <SupportingText size="small" testID="v1-not-here">
        Not listed here: {V1_NOT_HERE}. Withdraw those where you made them.{source === 'phrase' ? '' : ' Deposits made inside Ambire open with its recovery phrase.'}
      </SupportingText>
      <DialogButton compact testID="v1-open-v1" onPress={() => { void Linking.openURL(V1_URL); }}>Open v1</DialogButton>
    </View>
  );
}

const RARE_AMOUNT = 'Few v1 deposits have this amount, so it is easier to trace back to yours.';

/** Part of one deposit, so its exact amount need not show up in one withdrawal. */
function AmountChoice({ deposit, typed, part, minimum, rare, busy, onTyped }: {
  deposit: V1Deposit; typed: string | null; part: MoveAmount; minimum: bigint | null; rare: RareAmount | null; busy: boolean; onTyped: (typed: string | null) => void;
}) {
  const { decimals } = v1PoolOf(deposit);
  const left = part.ok ? part.left : 0n;
  const instead = rare?.instead ?? null;
  return (
    <View className="gap-[8px]">
      <Text className="font-pp-sans-medium text-[14px] leading-[20px] text-text-secondary">Amount</Text>
      <TextField testID="v1-amount" accessibilityLabel="Amount to migrate" inputMode="decimal" editable={!busy} autoComplete="off"
        value={typed ?? formatUnits(deposit.value, decimals)} onChangeText={(next) => onTyped(next.replace(',', '.'))} />
      {typed !== null && <DialogButton compact testID="v1-amount-max" disabled={busy} onPress={() => onTyped(null)}>Max</DialogButton>}
      {!part.ok && part.reason && <FieldFeedback testID="v1-amount-error">{part.reason}</FieldFeedback>}
      {rare && <ActionNotice tone="warning"><ActionNoticeText testID="v1-rare">{RARE_AMOUNT}</ActionNoticeText></ActionNotice>}
      {rare && instead !== null && (
        <DialogButton compact testID="v1-common" disabled={busy} onPress={() => onTyped(formatUnits(instead, decimals))}>Migrate {formatUnits(instead, decimals)} {displayTokenSymbol(deposit.symbol)} instead</DialogButton>
      )}
      {left > 0n && <SupportingText testID="v1-left">{amountText(left, deposit)} stays in v1. Migrate it later, to another address if you do not want the two tied together.</SupportingText>}
      {left > 0n && minimum !== null && left < minimum && (
        <ActionNotice tone="warning"><ActionNoticeText testID="v1-left-small">What stays is too small to shield here on its own.</ActionNoticeText></ActionNotice>
      )}
    </View>
  );
}

function Destination({ deposits, wallet, v1Wallet, busy, blocked, error, onContinue, onDirect }: {
  deposits: readonly V1Deposit[]; wallet: Address | undefined; v1Wallet: Address | null; busy: string | null; blocked: boolean; error: string | null;
  /** Null for a new one-time address for each deposit. */
  onContinue: (recipient: Address | null) => void; onDirect?: () => void;
}) {
  const ensureWallet = useRequireConnection();
  // Its key can pay gas only out of what arrives, so this is for the chain's own coin.
  const canOneTime = deposits.every((d) => isNativeSymbol(d.symbol));
  const [wantsOneTime, setWantsOneTime] = useState(true);
  const oneTime = canOneTime && wantsOneTime;
  // Never filled in for the user: the address they use here is tied to both sides of the move.
  const [typed, setTyped] = useState('');
  const value = typed.trim();
  const recipient = isAddress(value) && !isAddressEqual(value, zeroAddress) ? value : null;
  const gas = [...new Set(deposits.filter((d) => d.symbol !== 'ETH' && d.symbol !== 'BNB')
    .map((d) => `${getChainConfig(d.chainId)?.nativeCurrency.symbol ?? 'gas'} on ${chainName(d.chainId)}`))].join(', ');
  const directButton = onDirect && <DialogButton testID="v1-use-direct" disabled={busy !== null} onPress={onDirect}>Shield in one step instead</DialogButton>;
  if (oneTime) {
    return (
      <View className="gap-[10px]" testID="v1-one-time">
        <Text className="font-pp-sans-medium text-[14px] leading-[20px] text-text-secondary">One-time address</Text>
        <SupportingText>
          {deposits.length > 1 ? 'Each deposit goes to its own new address, then to v2.' : 'Goes to a new address, then to v2.'} Your wallet signs twice to make {deposits.length > 1 ? 'them' : 'it'}. The amounts will be public, your wallet will not.
        </SupportingText>
        <SupportingText testID="v1-one-time-gas">A little stays on the address for gas.</SupportingText>
        {error && <FieldFeedback>{error}</FieldFeedback>}
        <DialogButton variant="primary" testID="v1-one-time-continue" disabled={blocked || busy !== null} onPress={() => { if (ensureWallet()) onContinue(null); }}>
          {busy ?? (deposits.length > 1 ? `Review ${deposits.length} deposits` : 'Continue')}
        </DialogButton>
        <DialogButton testID="v1-use-typed" disabled={busy !== null} onPress={() => setWantsOneTime(false)}>Use an address of mine</DialogButton>
        {directButton}
      </View>
    );
  }
  return (
    <View className="gap-[10px]">
      <Text className="font-pp-sans-medium text-[14px] leading-[20px] text-text-secondary">Wallet for the migration</Text>
      <SupportingText testID="v1-recipient-note">Gets the funds from v1, then sends them to v2. Use a wallet you control.</SupportingText>
      <RecipientField testID="v1-recipient" accessibilityLabel="Wallet for the migration" placeholder="0x…" value={typed}
        onChangeText={setTyped} editable={busy === null} invalid={value !== '' && !recipient} spellCheck={false} autoComplete="off" />
      {wallet && value === '' && <DialogButton compact testID="v1-use-wallet" disabled={busy !== null} onPress={() => setTyped(wallet)}>Use {shortAddress(wallet)}</DialogButton>}
      <SupportingText testID="v1-public">
        The amount and this address will be public. Shielding from it links it to your new balance too. A new address in your wallet keeps your other addresses out of it.
      </SupportingText>
      {deposits.length > 1 && <SupportingText testID="v1-together">One address for all {deposits.length} also shows they belong to the same person. Migrate them separately to avoid that.</SupportingText>}
      {gas !== '' && <SupportingText testID="v1-gas">It needs {gas} to shield.</SupportingText>}
      {recipient && v1Wallet && isAddressEqual(recipient, v1Wallet) && (
        <ActionNotice tone="warning"><ActionNoticeText testID="v1-same-wallet">This is your v1 wallet. Anyone can then tie this withdrawal to it.</ActionNoticeText></ActionNotice>
      )}
      {error && <FieldFeedback>{error}</FieldFeedback>}
      <DialogButton variant="primary" testID="v1-continue" disabled={!recipient || blocked || busy !== null} onPress={() => { if (recipient) onContinue(recipient); }}>
        {busy !== null ? busy : deposits.length > 1 ? `Review ${deposits.length} deposits` : 'Continue'}
      </DialogButton>
      {canOneTime
        ? <DialogButton testID="v1-use-one-time" disabled={busy !== null} onPress={() => setWantsOneTime(true)}>Use a one-time address</DialogButton>
        : <SupportingText testID="v1-one-time-why">One-time addresses work for ETH and BNB only. Other tokens leave nothing to pay the gas with.</SupportingText>}
      {directButton}
    </View>
  );
}

/** What the one-transaction way needs before anything is quoted: an unlocked account on mainnet. */
function DirectStart({ count, kind, busy, blocked, error, answer, onContinue, onOwn, onOther }: {
  count: number; kind: ShieldToKind; busy: string | null; blocked: boolean; error: string | null; answer: OneStepAnswer; onContinue: () => void; onOwn: () => void; onOther: () => void;
}) {
  const ensureConnected = useRequireConnection({ allowAccountKey: true });
  const ensureWallet = useRequireConnection();
  const { chainId } = useAccount();
  const { keysReady: unlocked } = usePoolSession();
  // The account made from the v1 one opens by itself. A wallet is still needed, to pay for setting it up.
  const keysReady = unlocked || kind === 'v1-key';
  const { openSeedDerivationModal } = useSeedDerivationModal();
  const { activeChain, selectChain } = useChainRouter();
  const press = () => {
    if (!(kind === 'v1-key' ? ensureWallet() : ensureConnected())) return;
    if (activeChain?.id !== V1_ONE_STEP_CHAIN_ID) { void selectChain(V1_ONE_STEP_CHAIN_ID); return; }
    if (!keysReady) { openSeedDerivationModal(); return; }
    onContinue();
  };
  const own = () => {
    if (!ensureWallet()) return;
    if (chainId !== V1_ONE_STEP_CHAIN_ID || activeChain?.id !== V1_ONE_STEP_CHAIN_ID) { void selectChain(V1_ONE_STEP_CHAIN_ID); return; }
    if (!keysReady) { openSeedDerivationModal(); return; }
    onOwn();
  };
  const account = kind === 'mine' ? 'your account' : 'that account';
  const label = activeChain?.id !== V1_ONE_STEP_CHAIN_ID ? 'Switch to Ethereum' : !keysReady ? 'Unlock to continue' : 'Continue';
  return (
    <View className="gap-[10px]">
      <SupportingText>{count > 1 ? `Shields ${count} deposits to ${account}, one after another. The amounts` : `Shields it to ${account} in one step. The amount`} will be public.</SupportingText>
      {answer === 'refused' && !error && <SupportingText>The relayer cannot do this right now.</SupportingText>}
      {error && <FieldFeedback testID="v1-error">{error}</FieldFeedback>}
      {answer !== 'refused' && (
        <DialogButton variant="primary" testID="v1-direct" disabled={blocked || busy !== null} onPress={press}>{busy ?? label}</DialogButton>
      )}
      {answer !== null && (
        <DialogButton testID="v1-own" disabled={blocked || busy !== null} onPress={own}>{busy !== null && answer === 'refused' ? busy.replace('Getting the fee', 'Getting the gas price') : 'Send from my wallet'}</DialogButton>
      )}
      <DialogButton testID="v1-use-address" disabled={busy !== null} onPress={onOther}>Withdraw to an address instead</DialogButton>
    </View>
  );
}

/** The unlocked, registered mainnet session that will own the new deposit. */
function useDirectSession(): DirectSession {
  const { ensureInitialized, assertCanDeposit, keystoreStatusForChain, identityMode } = usePoolSession();
  const { openKeystoreRegistrationModal } = useKeystoreRegistrationModal();
  return useCallback(async (to) => {
    const session = await ensureInitialized();
    // Someone else's account was checked before the quote. Nothing of this one goes into the deposit.
    if (to?.kind === 'other') return session;
    await assertCanDeposit(V1_ONE_STEP_CHAIN_ID).catch((error: Error) => { throw new OneStepRefusal(error.message); });
    const registered = await session.isKeystoreRegistered();
    const refusal = ownRegistrationRefusal(await keystoreStatusForChain(V1_ONE_STEP_CHAIN_ID), registered);
    if (refusal) throw new OneStepRefusal(refusal);
    if (!registered) {
      if (identityMode !== 'key') {
        openKeystoreRegistrationModal({ title: 'Register before you shield', primaryLabel: 'Register' });
      }
      throw new OneStepRefusal('Register your account once, then confirm again. Nothing was sent.');
    }
    return session;
  }, [ensureInitialized, assertCanDeposit, keystoreStatusForChain, identityMode, openKeystoreRegistrationModal]);
}

function Review({ review, minimumOf, rareOf, error, onBack, onConfirm }: {
  review: V1Review; minimumOf: (of: V1Deposit) => bigint | null; rareOf: (of: V1Deposit, amount: bigint) => RareAmount | null; error: string | null; onBack: () => void; onConfirm: () => void;
}) {
  const { items, to, own, signer } = review;
  const [first] = items;
  const { recipient } = first;
  // What reaches the pool: a one-time address keeps its gas.
  const shields = ({ quote, gas = 0n }: (typeof items)[number]) => (quote.received > gas ? quote.received - gas : 0n);
  const small = items.filter((item) => { const minimum = minimumOf(item.deposit); return shields(item) === 0n || (minimum !== null && shields(item) < minimum); });
  const rare = items.filter(({ deposit, amount }) => rareOf(deposit, amount) !== null);
  return (
    <View className="gap-[12px]">
      {items.length === 1
        ? <OperationSummary label={recipient ? 'You receive' : 'You shield'} amount={amountText(first.quote.received, first.deposit)} />
        : <SupportingText>{items.length} {recipient ? 'withdrawals' : 'migrations'}, one after another.{own ? ' Your wallet asks for each.' : ''}</SupportingText>}
      {items.map(({ deposit, amount, quote, recipient: address, gas }) => (
        <SummaryDetails key={deposit.id}>
          <SummaryRow label="v1 deposit"><Text className={transactionValueType}>{amountText(deposit.value, deposit)}</Text></SummaryRow>
          <SummaryRow label="Network"><Text className={transactionValueType} testID="v1-review-chain">{chainName(deposit.chainId)}</Text></SummaryRow>
          {amount < deposit.value && <SummaryRow label="You migrate"><Text className={transactionValueType} testID="v1-review-amount">{amountText(amount, deposit)}</Text></SummaryRow>}
          {amount < deposit.value && <SummaryRow label="Stays in v1"><Text className={transactionValueType} testID="v1-review-left">{amountText(deposit.value - amount, deposit)}</Text></SummaryRow>}
          {!own && <SummaryRow label="Relayer fee"><Text className={transactionValueType}>{amountText(amount - quote.received, deposit)}</Text></SummaryRow>}
          {items.length > 1 && !own && <SummaryRow label={recipient ? 'You receive' : 'You shield'}><Text className={transactionValueType} testID="v1-review-received">{amountText(quote.received, deposit)}</Text></SummaryRow>}
          {gas !== undefined && <SummaryRow label="Kept for gas, about"><Text className={transactionValueType} testID="v1-review-kept">{amountText(gas, deposit)}</Text></SummaryRow>}
          {signer && <SummaryRow label="One-time address"><Text className={transactionValueType} testID="v1-review-one-time">{address && shortAddress(address)}</Text></SummaryRow>}
        </SummaryDetails>
      ))}
      {(!signer || to) && (
        <SummaryDetails>
          {own && <SummaryRow label="Gas, about"><Text className={transactionValueType} testID="v1-review-gas">{ethAtLeast(own.gasWei)} ETH</Text></SummaryRow>}
          {own && <SummaryRow label="From"><Text className={transactionValueType} testID="v1-review-from">{shortAddress(own.sender)}</Text></SummaryRow>}
          {!signer && <SummaryRow label="To"><Text className={transactionValueType} testID="v1-review-to">{recipient ? shortAddress(recipient) : to ? 'Shielded balance' : 'Your shielded balance'}</Text></SummaryRow>}
          {to && <SummaryRow label={recipient ? 'Then shield to' : 'Account'}><Text className={transactionValueType} testID="v1-review-account">{to.kind === 'v1-key' ? 'My v1 key, ' : ''}{shortAddress(to.address)}</Text></SummaryRow>}
        </SummaryDetails>
      )}
      {own && <SupportingText testID="v1-own-note">This wallet pays the gas and will be public as the sender.</SupportingText>}
      {signer && items.some(({ deposit, amount }) => amount < deposit.value) && (
        <SupportingText testID="v1-same-one-time">What stays in v1 would use the same one-time address later.</SupportingText>
      )}
      {rare.length > 0 && (
        <ActionNotice tone="warning">
          <ActionNoticeText testID="v1-review-rare">
            {items.length === 1 ? RARE_AMOUNT
              : `Few v1 deposits have ${rare.length === 1 ? 'this amount' : 'these amounts'}: ${rare.map(({ deposit, amount }) => amountText(amount, deposit)).join(', ')}. Migrate ${rare.length === 1 ? 'it' : 'them'} one at a time to pick a more common one.`}
          </ActionNoticeText>
        </ActionNotice>
      )}
      {small.length > 0 && (
        <ActionNotice tone="warning">
          <ActionNoticeText testID="v1-small">{recipient ? 'Too small to shield on its own' : 'Too small to shield, so go back and leave it out'}: {small.map(({ deposit, quote }) => amountText(quote.received, deposit)).join(', ')}.</ActionNoticeText>
        </ActionNotice>
      )}
      {error && <FieldFeedback testID="v1-error">{error}</FieldFeedback>}
      <DialogButton variant="primary" testID="v1-withdraw" disabled={small.length > 0 && !recipient} onPress={onConfirm}>{recipient ? 'Withdraw' : 'Shield'}{items.length > 1 ? ` ${items.length}` : ''}</DialogButton>
      <DialogButton onPress={onBack}>Back</DialogButton>
    </View>
  );
}

/** `onRetry` drops the deposits read so far: the list no longer has the one that did not move. */
function PendingCard({ pending, stage, data, onRetry, reopen, keys }: {
  pending: PendingMove; stage: MoveStage; data: V1PublicState | null; onRetry: () => void; reopen: Reopen | null; keys: OneTimeKeys | null;
}) {
  const amount = amountText(pending.received, pending);
  const drop = () => dropPendingMove(pending.published);
  const { recipient } = pending;
  const landedTx = useMemo(() => (data ? withdrawalOf(data.pools, pending.published)?.transactionHash ?? null : null), [data, pending.published]);
  useKeepNote(landedTx, pending.note);
  const onShielded = useCallback((shieldTx?: `0x${string}`) => putPendingMove({ ...pending, shielded: true, ...(shieldTx ? { shieldTx } : {}) }), [pending]);
  const went = pending.to?.kind ?? pending.went;
  const finished = stage === 'shielded' || stage === 'approved';
  // A one-transaction move is done once it lands. Marked, so the account it went to is no longer stored.
  useEffect(() => { if (finished && !pending.shielded) onShielded(); }, [finished, onShielded, pending.shielded]);
  return (
    <View className="gap-[12px]" testID={`v1-${stage === 'waiting' ? 'pending' : stage}`}>
      {stage === 'landed' && recipient && pending.signer ? (
        <>
          <OperationSummary label="Not shielded yet" amount={amount} />
          <ActionNotice tone="warning" title="Shield it to finish">
            <ActionNoticeText>It is public, at your one-time address {shortAddress(recipient)} on {chainName(pending.chainId)}. Only this page can shield it.</ActionNoticeText>
          </ActionNotice>
          <OneTimeStep pending={{ ...pending, recipient }} signer={pending.signer} keys={keys} reopen={reopen} onDone={onShielded} onReturned={drop} />
        </>
      ) : stage === 'landed' && recipient ? (
        <>
          <OperationSummary label="Not shielded yet" amount={amount} />
          <ActionNotice tone="warning" title="Shield it to finish">
            <ActionNoticeText>It is public, at {shortAddress(recipient)} on {chainName(pending.chainId)}.</ActionNoticeText>
          </ActionNotice>
          <ShieldStep pending={{ ...pending, recipient }} onDone={onShielded} reopen={reopen} />
          <SupportingText>You can also shield later, or another amount. That makes the two harder to match.</SupportingText>
          <DialogButton testID="v1-dismiss" onPress={drop}>Keep it in my wallet</DialogButton>
        </>
      ) : finished ? (
        <>
          <ActionNotice tone="success"><ActionNoticeText>{amount} from v1 is shielded{pending.to ? ` to ${shortAddress(pending.to.address)}` : went === 'v1-key' ? ' to your v1 key' : went ? ' to another account' : ''}{pending.signer ? ', minus gas' : ''}. {stage === 'approved' ? 'It is approved. You are done.' : 'It is waiting for approval.'}</ActionNoticeText></ActionNotice>
          {went === 'v1-key' && <SupportingText testID="v1-key-saved">To open that account elsewhere, export its account key from the menu. Or sign in to v1 here again and open it.</SupportingText>}
          <DialogButton testID="v1-done" onPress={drop}>Done</DialogButton>
        </>
      ) : stage === 'expired' ? (
        <>
          <ActionNotice tone="warning">
            <ActionNoticeText>Your {amount} {recipient ? 'withdrawal' : 'migration'} did not go through. Open your v1 account to try again.</ActionNoticeText>
          </ActionNotice>
          <DialogButton testID="v1-retry" onPress={() => { onRetry(); drop(); }}>Try again</DialogButton>
        </>
      ) : pending.sender && (!pending.hash || isLate(pending, data)) ? (
        <>
          <SupportingText testID="v1-own-waiting">
            {pending.hash ? 'Not confirmed yet. Check the transaction in your wallet.' : 'Confirm in your wallet. If you already did, it shows here once it lands.'}
          </SupportingText>
          <DialogButton testID="v1-start-over" onPress={() => { onRetry(); drop(); }}>Start over</DialogButton>
        </>
      ) : <FlowProgress message={recipient ? `Waiting for ${amount} to arrive on ${chainName(pending.chainId)}` : `Shielding ${amount}`} />}
    </View>
  );
}

/** Shows the new balance at once. Without it, the scheduled scan finds the note later. */
function useKeepNote(txHash: string | null, note: PendingMove['note']) {
  const { getCommittedManagers, sessionTarget, exportAccount, refreshNotes } = usePoolSession();
  useEffect(() => {
    const { noteManager } = getCommittedManagers();
    if (!txHash || !note || !noteManager || sessionTarget?.chainId !== V1_ONE_STEP_CHAIN_ID) return;
    if (!keepOneStepNote(noteManager as unknown as NoteStore, note, txHash, sessionTarget.address)) return;
    recordOwnAction({ kind: 'shield', chainId: V1_ONE_STEP_CHAIN_ID, txHash: txHash.toLowerCase(), timestamp: Date.now() });
    refreshNotes();
    exportAccount().catch(() => { /* the next scan writes it */ });
  }, [txHash, note, getCommittedManagers, sessionTarget, exportAccount, refreshNotes]);
}

/** The page shields for a one-time address: no wallet holds its key. */
function OneTimeStep({ pending, signer, keys, reopen, onDone, onReturned }: {
  pending: PendingMove & { recipient: Address }; signer: Address; keys: OneTimeKeys | null; reopen: Reopen | null; onDone: (tx?: `0x${string}`) => void; onReturned: () => void;
}) {
  const { to } = pending;
  const { identityMode, sessionAddress, keysReady } = usePoolSession();
  const ensureWallet = useRequireConnection();
  const ensureConnected = useRequireConnection({ allowAccountKey: true });
  const { openSeedDerivationModal } = useSeedDerivationModal();
  const { progress, error, shield, giveBack } = useOneTimeShield(pending, keys, onDone, onReturned);
  const keyOpen = to?.kind !== 'v1-key' || (identityMode === 'key' && !!sessionAddress && isAddressEqual(sessionAddress as Address, to.address));
  if (!keys) {
    return <SupportingText testID="v1-one-time-closed">Sign in to v1 below, with the same account, to make its key again. Your wallet {shortAddress(signer)} signs twice.</SupportingText>;
  }
  const press = () => {
    if (!ensureConnected()) return;
    if (!keysReady) { openSeedDerivationModal(); return; }
    shield();
  };
  return (
    <View className="gap-[10px]">
      {to && <SupportingText testID="v1-shield-to">Shields to {shortAddress(to.address)}.</SupportingText>}
      {error && <FieldFeedback testID="v1-one-time-error">{error}</FieldFeedback>}
      {reopen?.error && !keyOpen && <FieldFeedback>{reopen.error}</FieldFeedback>}
      {to && !keyOpen
        ? <DialogButton variant="primary" testID="v1-key-open" disabled={!reopen || reopen.progress !== null} onPress={() => { void reopen?.reopenV1Key(to.address); }}>{reopen?.progress ?? 'Open my v1 key'}</DialogButton>
        : <DialogButton variant="primary" testID="v1-one-time-shield" disabled={progress !== null} onPress={press}>{progress ?? (keysReady ? 'Shield' : 'Unlock to shield')}</DialogButton>}
      <SupportingText>You can also shield later. That makes the two harder to match.</SupportingText>
      <DialogButton testID="v1-one-time-return" disabled={progress !== null} onPress={() => { if (ensureWallet()) giveBack(); }}>Send to {shortAddress(signer)} instead</DialogButton>
      <SupportingText>Sending it there shows that wallet owns this migration.</SupportingText>
    </View>
  );
}

type Reopen = Pick<ReturnType<typeof useV1ShieldTo>, 'reopenV1Key' | 'progress' | 'error'>;

function ShieldStep({ pending, onDone, reopen }: { pending: PendingMove & { recipient: Address }; onDone: (tx?: `0x${string}`) => void; reopen: Reopen | null }) {
  const { chainId, to } = pending;
  const { identityMode, sessionAddress } = usePoolSession();
  // The form shields to whichever account is open, so the right one has to be.
  const keyOpen = to?.kind !== 'v1-key' || (identityMode === 'key' && !!sessionAddress && isAddressEqual(sessionAddress as Address, to.address));
  const recipientAddress = to?.kind === 'other' ? to.address : undefined;
  const { asset, decimals } = v1PoolOf(pending);
  const native = pending.symbol === 'ETH' || pending.symbol === 'BNB';
  const { address } = useAccount();
  const { open: openWalletPicker } = useWalletConnectModal();
  const { activeChain, selectChain } = useChainRouter();
  const { openDepositModal, flow, isOpen } = useDepositModal();
  const client = usePublicClient({ chainId });
  const [request, setRequest] = useState<{ amount: string } | null>(null);
  const opened = useRef<{ amount: string } | null>(null);
  const formSeen = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const onChain = activeChain?.id === chainId;
  const ready = address !== undefined && isAddressEqual(address, pending.recipient);

  // The shield form reads the selected network, so it opens once the switch has rendered.
  useEffect(() => {
    if (request === null || opened.current === request || !onChain) return;
    opened.current = request;
    openDepositModal({ ...(native ? { tokenSymbol: pending.symbol } : { tokenAddress: asset }), initialAmount: request.amount, recipientAddress });
  }, [request, onChain, openDepositModal, pending.symbol, native, asset, recipientAddress]);

  // Done once the form this opened succeeds, not on an earlier shield's result.
  useEffect(() => {
    if (opened.current === null) return;
    if (flow.step !== 'success') formSeen.current = true;
    else if (formSeen.current) onDone((flow.txHash as `0x${string}` | null) ?? undefined);
  }, [request, flow.step, flow.txHash, onDone]);

  const shield = useCallback(async () => {
    setError(null);
    try {
      let value = pending.received;
      if (native) {
        if (!client || !address) return;
        const [balance, gasPrice] = await Promise.all([client.getBalance({ address }), client.getGasPrice()]);
        const reserve = nativeDepositGasReserveWei({ gasPriceWei: (gasPrice * 11n) / 10n, chainId });
        const most = balance > reserve ? balance - reserve : 0n;
        if (value > most) value = most;
      }
      if (value <= 0n) { setError(`This wallet needs ${getChainConfig(chainId)?.nativeCurrency.symbol ?? 'the native coin'} for gas.`); return; }
      if (!onChain) await selectChain(chainId);
      setRequest({ amount: formatUnits(value, decimals) });
    } catch {
      setError('Could not read your balance. Try again.');
    }
  }, [address, chainId, client, decimals, native, onChain, pending, selectChain]);

  if (!ready) {
    return (
      <View className="gap-[10px]">
        <SupportingText testID="v1-connect-hint">Connect {shortAddress(pending.recipient)} to shield.</SupportingText>
        <DialogButton variant="primary" onPress={() => { void openWalletPicker(); }}>Connect wallet</DialogButton>
      </View>
    );
  }
  if (to && !keyOpen) {
    return (
      <View className="gap-[10px]">
        <SupportingText testID="v1-key-closed">This goes to {shortAddress(to.address)}, made from your v1 account. {reopen ? 'Open it to shield.' : 'Sign in to v1 below first.'}</SupportingText>
        {reopen?.error && <FieldFeedback>{reopen.error}</FieldFeedback>}
        {reopen && <DialogButton variant="primary" testID="v1-key-open" disabled={reopen.progress !== null} onPress={() => { void reopen.reopenV1Key(to.address); }}>{reopen.progress ?? 'Open my v1 key'}</DialogButton>}
      </View>
    );
  }
  return (
    <View className="gap-[10px]">
      {to && <SupportingText testID="v1-shield-to">Shields to {shortAddress(to.address)}.</SupportingText>}
      {error && <FieldFeedback>{error}</FieldFeedback>}
      <DialogButton variant="primary" testID="v1-shield" disabled={isOpen} onPress={() => { void shield(); }}>Shield</DialogButton>
    </View>
  );
}
