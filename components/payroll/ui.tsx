import { AppIcon, type IconName } from '@/components/ui/app-icon';
import React from 'react';
import { View, Text, ViewStyle } from 'react-native';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { DialogButton } from '@/components/ui/dialog-button';
import { TextField } from '@/components/ui/form-controls';
import { ActionTabButton } from '@/components/ui/action-controls';
import { PageControls } from '@/components/ui/page-controls';
import { UtilityIconButton } from '@/components/ui/menu-controls';
import { Pill } from '@/components/ui/pill';

import { Card } from '@/components/ui/card';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { formatToken } from '@/components/payroll/format';

// Payroll adapters retain domain naming; shared UI owners control appearance.

export function useC() {
  const { colorScheme } = useTheme();
  return Colors[colorScheme];
}

/** Joins optional layout classes for the payroll compositions. */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

export function shortAddr(a?: string | null): string {
  if (!a) return 'No address';
  return a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

// Payroll figures are exact (no k/M abbreviation). Decimals are token-aware
// inside formatToken (ETH 4, stablecoins 2).
export function fmtToken(n: number, currency: string): string {
  return formatToken(n, currency, { abbreviate: false });
}

export function PCard({ children, style, className }: { children: React.ReactNode; style?: ViewStyle; className?: string }) {
  return (
    // nw-keep(forwarded-style-contract): caller style applied LAST (caller-last precedence)
    <Card className={cx('gap-0', className)} style={style}>
      {children}
    </Card>
  );
}

export { CardTitle } from '@/components/ui/card';

/**
 * The centered empty/placeholder state for a card body: an optional bare icon,
 * an optional title, a muted line, and optional action(s) as children.
 */
export function CardEmptyState({ icon, title, description, children }: {
  icon?: IconName;
  title?: string;
  description: string;
  children?: React.ReactNode;
}) {
  const c = useC();
  return (
    <View className="items-center gap-[8px] py-[24px]">
      {/* nw-keep(data-color): muted glyph color (theme token) into the vector-icon color prop */}
      {icon ? <AppIcon name={icon} size={20} color={c.textMuted} /> : null}
      {title ? <Text className="font-pp-sans-semi-bold text-[14px] text-text">{title}</Text> : null}
      <Text className="max-w-[300px] text-center font-pp-sans text-[13px] leading-[20px] text-text-secondary">{description}</Text>
      {children}
    </View>
  );
}

export function PBadge({ label, variant = 'default', className }: { label: string; variant?: 'default' | 'success' | 'warning' | 'danger' | 'accent'; className?: string }) {
  const tone = variant === 'default' || variant === 'accent' ? 'neutral' : variant;
  return <View className={className ?? 'self-start'}><Pill tone={tone} label={label.charAt(0).toUpperCase() + label.slice(1)} /></View>;
}

// Lightweight bar chart (no chart lib) — values normalized to the max. Each
// column is a faint recessed track holding an accent-tinted fill, so the
// series reads as a chart rather than a wall of solid blocks. The current
// column (the caller marks it) is drawn brighter to anchor "now".
export function MiniBars({
  data,
  height = 152,
  currentIndex,
  formatValue,
}: {
  data: { label: string; value: number }[];
  height?: number;
  /** Index to highlight as the current period (brighter fill). */
  currentIndex?: number;
  /** Render the bar's value above it (e.g. the fiat format). Omit for no value row. */
  formatValue?: (value: number) => string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    // nw-keep(measured-or-inset): chart height is a caller-driven dimension (runtime value)
    <View className="flex-row items-end gap-[8px]" style={{ height }}>
      {data.map((d, i) => {
        const pct = d.value > 0 ? Math.max(4, (d.value / max) * 100) : 0;
        const current = i === currentIndex;
        return (
          <View key={`${d.label}-${i}`} className="h-full flex-1 items-center gap-[6px]">
            {formatValue ? (
              <Text numberOfLines={1} className={cx('text-[10px]', current ? 'font-pp-sans-medium text-text' : 'font-pp-sans text-text-muted')}>
                {d.value > 0 ? formatValue(d.value) : ' '}
              </Text>
            ) : null}
            <View className="w-full flex-1 justify-end overflow-hidden rounded-control bg-background-secondary">
              {pct > 0 ? (
                <View
                  className={cx('w-full rounded-control bg-accent', !current && 'opacity-[0.35]')}
                  // nw-keep(measured-or-inset): bar height is the value normalized to the series max (runtime %)
                  style={{ height: `${pct}%`, minHeight: 4 }}
                />
              ) : null}
            </View>
            <Text numberOfLines={1} className={cx('text-[10px]', current ? 'font-pp-sans-medium text-text' : 'font-pp-sans text-text-muted')}>{d.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function PButton({ label, onPress, variant = 'primary', icon, disabled, className, style }: {
  label: string; onPress: () => void; variant?: 'primary' | 'outline' | 'danger';
  icon?: IconName; disabled?: boolean; className?: string; style?: ViewStyle;
}) {
  const c = useC();
  const fg = variant === 'primary' ? c.buttonActionText : variant === 'danger' ? c.danger : c.text;
  return <DialogButton onPress={onPress} disabled={disabled} variant={variant === 'outline' ? 'secondary' : variant}
    className={className} style={style}
    leading={icon ? <AppIcon name={icon} size={16} color={fg} /> : undefined}>{label}</DialogButton>;
}

/** Soft square icon button (edit/delete row actions, pager chevrons). */
export function PIconButton({ name, onPress, tone = 'foreground', size = 16, disabled, accessibilityLabel }: {
  name: IconName;
  onPress: () => void;
  tone?: 'foreground' | 'muted' | 'danger';
  size?: number;
  disabled?: boolean;
  accessibilityLabel: string;
}) {
  const c = useC();
  const color = tone === 'danger' ? c.danger : tone === 'muted' ? c.textMuted : c.text;
  return (
    <UtilityIconButton
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      {/* nw-keep(data-color): tone color (theme token) into the vector-icon color prop */}
      <AppIcon name={name} size={size} color={color} />
    </UtilityIconButton>
  );
}

/** Text input with the payroll field chrome. */
export function PInput({ value, onChangeText, placeholder, keyboardType, className, accessibilityLabel }: {
  value: string;
  onChangeText: (s: string) => void;
  placeholder?: string;
  accessibilityLabel?: string;
  keyboardType?: 'default' | 'numeric';
  className?: string;
}) {
  return (
    <TextField comfortable
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      autoCapitalize="none"
      autoCorrect={false}
      keyboardType={keyboardType ?? 'default'}
      className={className}
      accessibilityLabel={accessibilityLabel ?? placeholder}
    />
  );
}

/** Labeled form row (field label over its control). */
export function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View className="gap-[6px]">
      <Text className="font-pp-sans-medium text-[14px] leading-[20px] text-text-secondary">{label}</Text>
      {children}
    </View>
  );
}

/** Selectable filter/option chip. */
export function PChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <ActionTabButton selected={selected} compact={false} narrow={false} roomy staticThumb onPress={onPress}>{label}</ActionTabButton>;
}

export type SegmentedOption<T extends string> = { value: T; label: string };

/**
 * Raised-thumb segmented value selector: a muted track with the active segment
 * lifted onto a card-background chip — the payroll stand-in for the kit's
 * SegmentedControl.
 */
export function PSegmented<T extends string>({ options, value, onChange }: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (v: T) => void;
}) {
  return <View className="flex-row flex-wrap self-start rounded-inner bg-background-secondary p-[4px]">
    {options.map(opt => <ActionTabButton key={opt.value} selected={opt.value === value} compact={false} narrow={false} roomy staticThumb onPress={() => onChange(opt.value)}>{opt.label}</ActionTabButton>)}
  </View>;
}

/**
 * Chevron pager for paged card lists: soft icon-button chevrons around a muted
 * "Page N of M" readout. `page` is 1-based. Renders nothing with a single
 * page, so consumers can mount it unconditionally.
 */
export function PPagination({ page, pageCount, onChange, className }: {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
  className?: string;
}) {
  return <View className={cx('items-center', className)}>
    <PageControls page={page} pages={pageCount} label="payroll" onPrevious={() => onChange(Math.max(1, page - 1))} onNext={() => onChange(Math.min(pageCount, page + 1))} />
  </View>;
}

/**
 * The payroll modal shell: scrim, centered card, title/description header with
 * the standard close control, scrolling body, fixed footer row. Stand-in for
 * the kit's Modal.
 */
export function PModal({ visible, onClose, title, description, footer, children }: {
  visible: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return <UtilityDialog visible={visible} onClose={onClose} title={title} description={description} footer={footer}>{children}</UtilityDialog>;
}
