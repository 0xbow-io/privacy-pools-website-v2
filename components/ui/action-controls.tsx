import { FigureText } from './share-figure';
import { LOADING_FIGURE } from '@/services/token-format';
import { cardAmount } from '@/services/my-pools-display';
import { DialogActionContext } from './dialog-actions';
import { DialogButton } from './dialog-button';
import { AppIcon } from './app-icon';
import { forwardRef, useContext, useState, type ReactNode } from 'react';
import { Pressable, Text, TextInput, View, type PressableProps, type ViewProps, type TextProps, type TextInputProps } from 'react-native';
import { OPERATION_PANEL_GAP, actionButtonClass, actionButtonTextClass, actionCardSpacing, actionAmountFontSize, COMPACT_BUTTON_FACE, NEUTRAL_CONTROL_FACE, ACTION_CARD_LABEL_TYPE, ACTION_CARD_HEADER, ACTION_CARD_LABEL } from './action-card-styles';
import { WEB_NO_OUTLINE } from './web-style-shims';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { fitAmountFontSize } from '@/services/token-amount';
import { localizeFigures } from '@/services/number-locale';

// nw-keep(forwarded-style-contract): controls preserve caller events, accessibility and native styles.
type ActionButtonProps = Omit<PressableProps, 'children'> & { children: ReactNode; className?: string; busy?: boolean; compact?: boolean };

/** One disabled state drives interaction, accessible state, surface and label. */
export function ActionButton({ children, disabled = false, busy = false, compact = false, className = '', accessibilityState, ...props }: ActionButtonProps) {
  const unavailable = disabled || busy;
  const dialog = useContext(DialogActionContext);
  if (dialog) return <DialogButton {...props} variant="primary" disabled={unavailable}
    accessibilityState={{ ...accessibilityState, busy }} aria-busy={busy}>{children}</DialogButton>;
  return <Pressable hitSlop={6} {...props} accessibilityRole="button" disabled={unavailable}
    accessibilityState={{ ...accessibilityState, disabled: unavailable, busy }} aria-busy={busy}
    className={`${actionButtonClass(unavailable, compact)} ${className}`}>
    <Text className={actionButtonTextClass(unavailable)}>{children}</Text>
  </Pressable>;
}

/** Group adjacent amount, output and detail panels independently of the surrounding dialog. */
export function OperationPanels({ children, testID }: Pick<ViewProps, 'children' | 'testID'>) {
  return <View testID={testID} className={`w-full ${OPERATION_PANEL_GAP}`}>{children}</View>;
}

/** Amount content and financial behavior stay with the form; panel geometry stays here. */
export function AmountPanel({ compact, output = false, invalid = false, focused = false, focusWithin = false, className = '', ...props }: ViewProps & {
  compact: boolean; output?: boolean; invalid?: boolean; focused?: boolean; focusWithin?: boolean;
}) {
  return <View {...props} className={`${actionCardSpacing(compact)} rounded-inner border ${
    invalid ? '!border-danger' : focused ? 'border-control-border' : 'border-transparent'
  } ${output ? 'bg-output-surface' : 'bg-background-secondary'} ${focusWithin ? 'focus-within:border-control-border' : ''} ${className}`} />;
}

export function AmountPanelHeader({ children, trailingAction, ...props }: ViewProps & { trailingAction?: ReactNode }) {
  return <View {...props} className={`${ACTION_CARD_HEADER} items-center ${trailingAction ? '' : 'flex-wrap'}`}>
    {children}
    {trailingAction && <View className="-my-[8px]">{trailingAction}</View>}
  </View>;
}

export function AmountPanelLabel({ children }: { children: ReactNode }) {
  return <Text className={ACTION_CARD_LABEL}>{children}</Text>;
}

/** Inset track for ledger filters and chart ranges; the selected tab supplies the thumb. */
export function SegmentedTabGroup({ children, accessibilityLabel, className = '' }: { children: ReactNode; accessibilityLabel: string; className?: string }) {
  return <View accessibilityRole="tablist" accessibilityLabel={accessibilityLabel}
    className={`max-w-full flex-row flex-wrap items-center self-start rounded-inner bg-background-secondary p-[2px] ${className}`}>{children}</View>;
}

/** In-place action tab; the hub retains selection and reduced-motion settling. */
export function ActionTabButton({ children, selected, compact, narrow, fill = false, staticThumb = false, roomy = false, dense = false, disabled, accessibilityState, ...props }: ActionButtonProps & {
  selected: boolean; compact: boolean; narrow: boolean; fill?: boolean; staticThumb?: boolean; roomy?: boolean; dense?: boolean;
}) {
  return <Pressable hitSlop={dense ? { top: 8, bottom: 8, left: 0, right: 0 } : undefined} {...props} accessibilityRole="tab" disabled={disabled}
    accessibilityState={{ ...accessibilityState, selected, disabled: !!disabled }} aria-selected={selected}
    className={`interaction-tab menu-option-focus ${fill ? 'grow' : ''} ${dense ? 'interaction-tab-flush min-h-[28px]' : 'min-h-[44px]'} justify-center items-center rounded-control ${roomy ? 'px-[14px]' : dense ? (compact ? 'px-[6px]' : 'px-[10px]') : compact ? 'px-[2px]' : 'px-[6px]'} ${dense ? 'py-[4px]' : 'py-[10px]'}`}>
    {staticThumb && selected && <View pointerEvents="none" className={`absolute ${dense ? 'inset-0' : 'top-[6px] bottom-[6px] left-[2px] right-[2px]'} rounded-control bg-selection-surface`} />}
    <Text numberOfLines={1} className={`font-pp-sans-medium ${narrow ? 'text-[13px]' : 'text-[14px]'} ${disabled && !selected ? 'text-text-muted' : selected ? 'text-text' : 'text-text-secondary'}`}>{children}</Text>
  </Pressable>;
}


/** Fiat equivalents and balances share one size; only emphasis changes. */
export function AmountMetadata({ primary = false, className = '', children, ...props }: TextProps & { primary?: boolean }) {
  return <Text {...props} className={`text-[14px] leading-[20px] ${primary ? 'font-pp-sans-medium text-text' : 'font-pp-sans text-text-secondary'} ${className}`}>{typeof children === 'string' ? localizeFigures(cardAmount(children)) : children}</Text>;
}

/** Groups a currency prefix with its figure, independently of the asset-selector gap. */
export function AmountFigure(props: ViewProps) {
  return <View {...props} className="min-w-0 flex-1 flex-row items-center gap-[2px]" />;
}

/** Typography and measured fitting are shared; values and edits remain owned by each flow. */
export const AmountInput = forwardRef<TextInput, TextInputProps & { compact: boolean; fitToWidth?: boolean }>(function AmountInput(
  { compact, fitToWidth = true, className = '', style, onLayout, value, ...props }, ref,
) {
  const { colorScheme } = useTheme();
  const [fieldWidth, setFieldWidth] = useState(0);
  const maxFontSize = actionAmountFontSize(compact);
  const fontSize = fitToWidth ? fitAmountFontSize(value ?? '', fieldWidth, maxFontSize) : maxFontSize;
  return <TextInput placeholder="0" keyboardType="numeric" placeholderTextColor={Colors[colorScheme].text}
    {...props} ref={ref} value={value}
    onLayout={!fitToWidth ? onLayout : event => {
      event.nativeEvent.layout.width > 0 && setFieldWidth(Math.round(event.nativeEvent.layout.width));
      onLayout?.(event);
    }}
    className={`h-[38px] py-0 font-pp-sans-medium tracking-[-1px] text-text ${className}`}
    // nw-keep(measured-or-inset): long amount fitting uses the measured input width, never changes its value.
    // nw-keep(platform-css): the owning panel supplies the focus boundary on web; native receives an empty reset.
    style={[WEB_NO_OUTLINE, { fontSize, lineHeight: Math.ceil(fontSize * 1.16) }, style]} />;
});

export function AmountValue({ compact = false, receipt = false, secondary = false, summary = false, className = '', children, style, onLayout, ...props }: TextProps & { compact?: boolean; receipt?: boolean; secondary?: boolean; summary?: boolean }) {
  const [fieldWidth, setFieldWidth] = useState(0);
  const amount = typeof children === 'string' || typeof children === 'number' ? cardAmount(String(children)) : '';
  const loading = amount.includes(LOADING_FIGURE);
  const display = loading || !amount ? amount : localizeFigures(amount);
  const maxSize = receipt ? 16 : actionAmountFontSize(compact);
  const typography = receipt ? 'leading-[22px] text-text'
    : summary ? 'text-[14px] text-text-secondary'
    : `leading-[38px] tracking-[-1px] ${secondary ? 'text-text-secondary' : 'text-text'}`;
  return <Text numberOfLines={1} {...props}
    onLayout={summary || !amount ? onLayout : event => {
      event.nativeEvent.layout.width > 0 && setFieldWidth(Math.round(event.nativeEvent.layout.width));
      onLayout?.(event);
    }}
    // nw-keep(measured-or-inset): outputs use the same measured fitting as editable amounts, including on web.
    style={[!summary ? { fontSize: fitAmountFontSize(receipt ? display : amount, fieldWidth, maxSize) } : undefined, style]}
    className={`font-pp-sans-medium ${typography} ${className}`}>{loading ? <FigureText text={amount} /> : display || children}</Text>;
}

/** Muted presets may still explain a limit when pressed; only disabled prevents activation. */
export function AmountPreset({ children, onCard = false, selected = false, muted = false, invalid = false, subdued = false, size = 'small', disabled, accessibilityState, ...props }: Omit<ActionButtonProps, 'busy' | 'compact' | 'className'> & {
  onCard?: boolean; selected?: boolean; muted?: boolean; invalid?: boolean; subdued?: boolean; size?: 'compact' | 'small' | 'large';
}) {
  return <Pressable {...props} hitSlop={8} accessibilityRole="button" disabled={disabled}
    accessibilityState={{ ...accessibilityState, disabled: !!disabled }}
    className={`amount-preset interaction-control items-center justify-center rounded-control ${selected ? 'bg-selection-surface dark:bg-control-pressed' : onCard ? 'bg-background-secondary dark:bg-control-surface' : 'bg-control-surface'} ${size === 'large' ? 'min-w-[50px] px-[12px] py-[6px]' : size === 'compact' ? 'min-h-[28px] min-w-[32px] px-[5px] py-[4px]' : 'min-h-[28px] min-w-[34px] px-[8px] py-[4px]'}`}>
    <Text className={`${size === 'large' ? 'text-[13px]' : 'text-[12px]'} ${selected ? 'font-pp-bold' : size === 'large' ? 'font-pp-regular' : 'font-pp-medium'} ${invalid ? 'text-danger' : disabled ? 'text-text-muted' : muted || subdued ? 'text-text-secondary' : 'text-text'}`}>{typeof children === 'string' ? localizeFigures(cardAmount(children)) : children}</Text>
  </Pressable>;
}

export function RecipientToggle({ children, expanded, accessibilityState, ...props }: Omit<ActionButtonProps, 'busy' | 'compact' | 'className'> & { expanded: boolean }) {
  const { colorScheme } = useTheme();
  return <Pressable hitSlop={8} {...props} accessibilityRole="button" accessibilityState={{ ...accessibilityState, expanded }} aria-expanded={expanded}
    className="interaction-surface interaction-focus min-h-[32px] flex-row items-center justify-center gap-[6px] rounded-control px-[11px] py-[4px] active:bg-control-pressed">
    {!expanded && <AppIcon name="pencil" size={14} color={Colors[colorScheme].text} />}
    <Text className={`${ACTION_CARD_LABEL_TYPE} text-text`}>{children}</Text>
  </Pressable>;
}

/** A 38px action centered on the standard 20px card title line. */
export function CardSignInButton({ retry, onPress, testID }: { retry: boolean; onPress: () => void; testID?: string }) {
  return <View testID={testID} className="shrink-0">
    <Pressable hitSlop={6} accessibilityRole="button" onPress={onPress} className={NEUTRAL_CONTROL_FACE}>
      <Text className={`${ACTION_CARD_LABEL_TYPE} text-text`}>{retry ? 'Retry' : 'Sign in to sync'}</Text>
    </Pressable>
  </View>;
}

export function SecondaryButton({ children, compact = false, inset = false, className = '', disabled, accessibilityState, ...props }: Omit<ActionButtonProps, 'busy'> & { inset?: boolean }) {
  return <DialogButton {...props} disabled={disabled} accessibilityState={accessibilityState} inset={inset}
    className={`${compact ? COMPACT_BUTTON_FACE : ''} ${className}`}>{children}</DialogButton>;
}
