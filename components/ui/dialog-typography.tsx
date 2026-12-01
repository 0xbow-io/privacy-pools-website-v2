import { createContext, useContext, type ReactNode } from 'react';
import { Text, View, type TextProps } from 'react-native';

// nw-keep(forwarded-style-contract): preserve Text accessibility, selection, test IDs and caller layout styles.
/** Utility dialogs share a readable hierarchy. Financial figures keep their own roles. */
export function DialogTitle({ className = '', ...props }: TextProps) {
  return <Text {...props} accessibilityRole="header" className={`font-pp-sans-semi-bold text-left text-[20px] leading-[26px] text-text ${className}`} />;
}

export const DialogTextToneContext = createContext<'default' | 'secondary'>('secondary');

export function DialogText({ tone, weight = 'regular', className = '', ...props }: TextProps & {
  tone?: 'default' | 'secondary' | 'muted' | 'danger' | 'warning' | 'success';
  weight?: 'regular' | 'medium' | 'semibold';
}) {
  const inheritedTone = useContext(DialogTextToneContext);
  const color = { default: 'text-text', secondary: 'text-text-secondary', muted: 'text-text-muted', danger: 'text-danger', warning: 'text-warning', success: 'text-success' }[tone ?? inheritedTone];
  const font = { regular: 'font-pp-sans', medium: 'font-pp-sans-medium', semibold: 'font-pp-sans-semi-bold' }[weight];
  return <Text {...props} className={`${font} text-[14px] leading-[20px] ${color} ${className}`} />;
}

export function DialogDetail({ label, value, detail, emphasized = false }: { label: string; value: ReactNode; detail?: ReactNode; emphasized?: boolean }) {
  const row = <View className="flex-row flex-wrap items-center justify-between gap-[12px]">
    <DialogText tone="muted" weight="medium">{label}</DialogText>
    <DialogText tone={emphasized ? 'default' : undefined} weight={emphasized ? 'semibold' : 'medium'} className="text-right">{value}</DialogText>
  </View>;
  if (!detail) return row;
  return <View className="gap-[2px]">
    {row}
    <DialogText tone="muted">{detail}</DialogText>
  </View>;
}
