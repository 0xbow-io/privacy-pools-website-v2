import { forwardRef } from 'react';
import { Platform, Pressable, Text, TextInput, View, type TextProps, type TextInputProps, type ViewProps } from 'react-native';
import type { ReactNode } from 'react';
import { BUTTON_HEIGHT, COMPACT_BUTTON_FACE } from './action-card-styles';
import { SelectionMark } from './selection-mark';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { WEB_NO_OUTLINE } from './web-style-shims';
import { ACTION_FIELD_CLASS, FORM_FIELD_CLASS, PICKER_SEARCH_FIELD_CLASS, SEARCH_FIELD_CLASS, COMPACT_SEARCH_FIELD_CLASS } from './form-field';

/** Inline validation sits with its field and grows only when the message wraps. */
export function FieldFeedback({ tone = 'danger', className = '', ...props }: TextProps & { tone?: 'danger' | 'warning' }) {
  return <Text accessibilityLiveRegion="polite" {...props}
    className={`font-pp-sans-medium text-[14px] leading-[20px] ${tone === 'danger' ? 'text-danger' : 'text-warning'} ${className}`} />;
}

/** Geometry-free input for specialized fields; callers retain layout and state ownership. */
export const BaseTextInput = forwardRef<TextInput, TextInputProps>(function BaseTextInput({ className = '', style, ...props }, ref) {
  return <TextInput {...props} ref={ref} className={`focus:border-text-secondary ${className}`}
    // nw-keep(platform-css): fields use their existing boundary, never the browser halo.
    style={[WEB_NO_OUTLINE, style]} />;
});

// nw-keep(forwarded-style-contract): fields preserve caller bindings, refs and native TextInput props.
export function FieldSurface({ invalid = false, action = false, className = '', ...props }: ViewProps & { invalid?: boolean; action?: boolean }) {
  return <View {...props} className={`${action ? ACTION_FIELD_CLASS : FORM_FIELD_CLASS} ${Platform.OS === 'web' ? 'focus-within:border-text-secondary' : ''} ${invalid ? '!border-danger' : 'border-control-border'} ${className}`} />;
}
/** Editable field; embedded inputs let FieldSurface own the unblurred focus boundary. */
export const TextField = forwardRef<TextInput, TextInputProps & { invalid?: boolean; comfortable?: boolean; action?: boolean; embedded?: boolean }>(function TextField(
  { invalid = false, comfortable = false, action = false, embedded = false, className = '', style, ...props }, ref,
) {
  const { colorScheme } = useTheme();
  return <BaseTextInput placeholderTextColor={Colors[colorScheme].textSecondary} {...props} ref={ref} aria-invalid={invalid || undefined}
    // nw-keep(platform-css): the shared field owns the focus border instead of the browser outline.
    style={style}
    className={`${embedded ? '' : action ? ACTION_FIELD_CLASS : FORM_FIELD_CLASS} w-full px-[14px] ${action ? 'py-0' : props.multiline ? 'py-[11px]' : 'py-[3px] min-[541px]:py-[11px]'} font-pp-regular ${comfortable ? 'text-[16px] leading-[24px]' : 'text-[14px]'} text-text ${invalid ? '!border-danger' : 'border-control-border'} ${className}`} />;
});

export const RecipientField = forwardRef<TextInput, TextInputProps & { invalid?: boolean; embedded?: boolean }>(function RecipientField(
  { invalid = false, embedded = false, className = '', style, ...props }, ref,
) {
  const { colorScheme } = useTheme();
  if (!embedded) return <TextField action autoCapitalize="none" autoCorrect={false} {...props} ref={ref} invalid={invalid} className={className} style={style} />;
  return <BaseTextInput autoCapitalize="none" autoCorrect={false} placeholderTextColor={Colors[colorScheme].textSecondary} {...props} ref={ref} aria-invalid={invalid || undefined}
    // nw-keep(platform-css): an embedded input relies on FieldSurface for its focus boundary.
    style={style}
    className={`text-[14px] flex-1 self-stretch p-0 m-0 font-pp-regular ${props.value ? 'text-text' : 'text-text-secondary'} ${className}`} />;
});
export const SearchField = forwardRef<TextInput, TextInputProps & { compact?: boolean; picker?: boolean }>(function SearchField({ compact = false, picker = false, className = '', style, ...props }, ref) {
  const { colorScheme } = useTheme();
  // nw-keep(data-color): TextInput receives the themed placeholder ink through its native prop.
  return <BaseTextInput placeholderTextColor={Colors[colorScheme].textMuted} autoCapitalize="none" autoCorrect={false} {...props} ref={ref}
    // nw-keep(platform-css): retain the field border as focus feedback, without a browser halo.
    style={style} className={`${picker ? PICKER_SEARCH_FIELD_CLASS : compact ? COMPACT_SEARCH_FIELD_CLASS : SEARCH_FIELD_CLASS} ${className}`} />;
});

/** Multi-selection control; neutral selected material matches filters and menus. */
export function SelectionChip({ selected, onPress, label, count, testID, compact = false }: {
  selected: boolean; onPress: () => void; label: string; count?: ReactNode; testID?: string; compact?: boolean;
}) {
  return <Pressable onPress={onPress} testID={testID} accessibilityRole="checkbox" accessibilityState={{ checked: selected }}
    className={`interaction-control min-h-[44px] ${compact ? '' : 'grow'} flex-row items-center justify-center gap-[8px] rounded-control border px-[12px] py-[10px] ${selected ? 'border-control-border bg-control-surface' : 'border-border-light bg-transparent'}`}>
    <SelectionMark selected={selected} />
    <Text className={`font-pp-sans-medium text-[14px] leading-[20px] ${selected ? 'text-text' : 'text-text-secondary'}`}>{label}</Text>
    {count != null && <Text className="font-pp-sans-medium text-[14px] leading-[20px] text-text-secondary">{count}</Text>}
  </Pressable>;
}

/** A single choice among token or slippage presets. */
export function ChoiceButton({ selected, disabled = false, label, leading, onPress, radio = false, compact = false, testID }: {
  selected: boolean; disabled?: boolean; label: string; leading?: ReactNode; onPress: () => void; radio?: boolean; compact?: boolean; testID?: string;
}) {
  return <Pressable testID={testID} accessibilityRole={radio ? 'radio' : 'button'} aria-pressed={radio ? undefined : selected} aria-checked={radio ? selected : undefined}
    accessibilityState={radio ? { checked: selected, disabled } : { selected, disabled }}
    disabled={disabled} onPress={onPress}
    className={`${compact ? 'h-[32px] interaction-surface' : BUTTON_HEIGHT + ' interaction-control border ' + (selected ? 'border-control-border' : 'border-transparent')} menu-option-focus flex-row items-center gap-[6px] rounded-control px-[10px] ${selected ? 'bg-control-surface' : 'bg-background-secondary'}`}>
    {leading}
    <Text className={`text-[13px] ${disabled ? 'text-text-muted' : 'text-text'} ${selected ? 'font-pp-bold' : 'font-pp-regular'}`}>{label}</Text>
  </Pressable>;
}

/** Compact filter face with a full-height touch target. */
export function FilterPill({ selected, label, faceTestID, onPress }: {
  selected: boolean; label: string; faceTestID?: string; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} aria-pressed={selected}
      onPress={onPress}
      className="interaction-focus group min-h-[44px] justify-center rounded-control py-[4px]"
    >
      <View testID={faceTestID} className={`${COMPACT_BUTTON_FACE} items-center justify-center rounded-control ${selected ? 'bg-button-primary group-active:bg-button-primary-pressed group-hover:bg-button-primary-pressed' : 'bg-background-secondary group-hover:bg-selection-surface group-active:bg-control-pressed'}`}>
        <Text className={`font-pp-sans-medium text-[13px] leading-[20px] ${selected ? 'text-button-primary-text' : 'text-text-secondary'}`}>{label}</Text>
      </View>
    </Pressable>
  );
}
