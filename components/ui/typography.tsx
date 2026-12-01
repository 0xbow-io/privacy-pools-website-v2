import { Text, type TextProps } from 'react-native';

// nw-keep(forwarded-style-contract): preserve Text accessibility, selection, layout and native style props.
export const transactionValueType = 'font-pp-sans-medium text-[14px] leading-[20px] text-text';
export const supportingTextSize = 'text-[13px] leading-[19px]';

/** Supporting prose; headings, amounts and financial formatting have separate owners. */
export function SupportingText({ size = 'default', muted = false, className = '', ...props }: TextProps & {
  size?: 'default' | 'small'; muted?: boolean;
}) {
  return <Text {...props} className={`font-pp-regular ${size === 'small' ? 'text-[12px] leading-[18px]' : supportingTextSize} ${muted ? 'text-text-muted' : 'text-text-secondary'} ${className}`} />;
}
