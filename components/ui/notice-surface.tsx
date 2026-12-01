import { View, type ViewProps } from 'react-native';

const tones = {
  neutral: 'border-border-light bg-background-secondary',
  danger: 'border-danger bg-danger-bg',
  warning: 'border-warning bg-warning-bg',
  success: 'border-success bg-success-bg',
} as const;

/** Status-panel material. The caller owns copy, announcement semantics, padding and layout. */
// nw-keep(forwarded-style-contract): retain caller accessibility, layout and native style props.
export function NoticeSurface({ tone, inset = false, className = '', ...props }: ViewProps & { tone: keyof typeof tones; inset?: boolean }) {
  return <View {...props} className={`${inset ? 'rounded-inner' : 'rounded-control'} border ${tones[tone]} ${className}`} />;
}
