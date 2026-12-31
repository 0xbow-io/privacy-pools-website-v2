import { cardAmount } from '@/services/my-pools-display';
import { compactPhoneLayout } from '@/services/header-nav';
import { PairOutput } from '@/components/ui/pair-arrow';
import type { ReactNode } from 'react';
import { Text, useWindowDimensions, View, type ViewProps } from 'react-native';

import { estimatedUsdLabel } from '@/services/estimated-usd';
import type { ShareBalanceDisplay } from '@/services/share-balance-display';
import { InlineFigureSkeleton } from './share-figure';
import { InfoHint } from './info-hint';
import { ACTION_CARD_LABEL } from './action-card-styles';
import { SummaryRow } from './modal-parts';
import { OperationPanels, AmountPanelLabel, AmountValue } from './action-controls';

/** Itemized fees and review details. SummaryRow owns each label/value pair. */
export function SummaryDetails({ children, testID }: Pick<ViewProps, 'children' | 'testID'>) {
  return <View testID={testID} className="w-full gap-[10px] rounded-inner bg-output-surface p-[16px]">{children}</View>;
}

/** The caller supplies the frozen quote or receipt figure, including its unit and qualifiers. */
export function OperationSummary({ label, amount, accessory, receipt = false, input = false, children }: {
  label?: string;
  amount: string;
  accessory?: ReactNode;
  receipt?: boolean;
  input?: boolean;
  children?: ReactNode;
}) {
  const compact = compactPhoneLayout(useWindowDimensions().width);
  const estimated = amount.startsWith('~') || amount.startsWith('≈');
  const heading = estimated && !/estimat/i.test(label ?? '') ? (label ? `${label} (estimated)` : 'Estimated amount') : label;
  const figure = <AmountValue testID="operation-summary-amount" compact={compact} selectable numberOfLines={0}>{amount}</AmountValue>;
  return (
    <View className={`w-full gap-[4px] rounded-inner px-[16px] py-[12px] ${input ? 'bg-background-secondary' : 'bg-output-surface'}`}>
      {(heading || (!receipt && accessory)) && <View className="flex-row items-center justify-between gap-[8px]">
        {heading && <AmountPanelLabel>{heading}</AmountPanelLabel>}
        {!receipt && accessory}
      </View>}
      {receipt && accessory ? <View className="flex-row items-center gap-[8px]"><View className="min-w-0 flex-1">{figure}</View>{accessory}</View> : figure}
      {children}
    </View>
  );
}

/** One chain, or both when the operation ends on another one. */
export function pendingChainText(source: string | null | undefined, destination: string | null | undefined): string | null {
  return source && destination ? `${source} to ${destination}` : source ?? destination ?? null;
}

/** What a running operation is doing with the money: where it goes and on which chain. */
export function PendingDetails({ rows, testID }: { rows: { label: string; value: string | null | undefined }[]; testID?: string }) {
  return (
    <SummaryDetails>
      {rows.filter((row) => !!row.value).map((row) => (
        <SummaryRow key={row.label} label={row.label} testID={testID ? `${testID}-${row.label.toLowerCase()}` : undefined}>
          <Text className="min-w-0 shrink font-pp-sans-medium text-[14px] leading-[20px] text-text">{row.value}</Text>
        </SummaryRow>
      ))}
    </SummaryDetails>
  );
}

export function DepositSwapSummary({ quote }: { quote: {
  inputAmountText: string;
  inputAmountUSD: string | null;
  depositAmountText: string;
} }) {
  return (
    <OperationPanels>
      <OperationSummary input label="You pay (estimated)" amount={quote.inputAmountText}>
        {!!quote.inputAmountUSD && <Text className="font-pp-sans text-[14px] text-text-secondary">{cardAmount(quote.inputAmountUSD)}</Text>}
      </OperationSummary>
      <PairOutput><OperationSummary label="You shield" amount={quote.depositAmountText} /></PairOutput>
    </OperationPanels>
  );
}

/**
 * A submitted swap in one compact panel: what went in and on which chain, and
 * what comes out and where. The caller labels the output as estimated until it has settled, and
 * leaves it out when nothing arrived as a note.
 */
export function SwapResultSummary({ inputLabel, inputText, inputWhere, outputLabel, outputText, outputWhere }: {
  inputLabel: string;
  inputText: string;
  inputWhere: string;
  outputLabel?: string;
  outputText?: string;
  outputWhere?: ReactNode;
}) {
  const row = (label: string, text: string, where?: ReactNode) => (
    <View className="w-full flex-row items-start justify-between gap-[12px]">
      <Text className={`${ACTION_CARD_LABEL} max-w-[50%]`}>{label}</Text>
      <View className="min-w-0 flex-1 items-end">
        <AmountValue receipt selectable numberOfLines={0} testID="operation-summary-amount" className="w-full text-right">{text}</AmountValue>
        {!!where && <Text className="text-right font-pp-sans text-[13px] leading-[18px] text-text-secondary">{where}</Text>}
      </View>
    </View>
  );
  return (
    <View className="w-full gap-[8px] rounded-inner bg-background-secondary px-[14px] py-[10px]" testID="swap-result-summary">
      {row(inputLabel, inputText, inputWhere)}
      {outputLabel && outputText && row(outputLabel, outputText, outputWhere)}
    </View>
  );
}

export function SwapReviewOutput({ label, value, chain, estimateHint }: { label: string; value: ShareBalanceDisplay; chain?: string; estimateHint?: string }) {
  const usd = value.loading ? null : estimatedUsdLabel(value.usd);
  return (
    <OperationSummary label={label} amount={value.text} accessory={<InfoHint accessibilityLabel="About the estimated output" hint={estimateHint ?? "The amount received depends on the swap execution price and fees."} />}>
      {(value.loading || usd || chain) && <Text className="font-pp-sans text-[14px] text-text-secondary">{value.loading && <InlineFigureSkeleton label="Loading dollar value" />}{value.loading && chain ? ' · ' : ''}{[usd && cardAmount(usd), chain].filter(Boolean).join(' · ')}</Text>}
    </OperationSummary>
  );
}
