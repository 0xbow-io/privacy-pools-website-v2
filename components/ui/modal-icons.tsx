import { AppIcon } from '@/components/ui/app-icon';
// The icon set the modal providers share.
//
// Each of these was defined byte-identically in up to seven components. Only the
// variants that were genuinely identical moved here: where a file drew its own
// version (the transfer modal's carets, for instance), that file keeps it, since
// consolidating a near-copy would silently change what is on screen.
//
// Sizes are baked in rather than props because every caller used the same one;
// add a prop the day a caller genuinely needs a different size.
import Svg, { Circle, Path } from 'react-native-svg';

/** 16px circled "i" for inline explanations. */
export function ModalInfoIcon({ color = '#999999' }: { color?: string }) {
  return <AppIcon name="info-circle-filled" size={16} color={color} />;
}

/** 16px solid caret, collapsed state. */
export function CaretDownIcon({ color = '#000000' }: { color?: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
      <Path d="M12 6L8 11L4 6H12Z" fill={color} />
    </Svg>
  );
}

/** 16px solid caret, expanded state. */
export function CaretUpIcon({ color = '#000000' }: { color?: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
      <Path d="M4 10L8 5L12 10H4Z" fill={color} />
    </Svg>
  );
}

/** 48px success mark for the settled state of a flow. */
export function CheckCircleIcon({ color = '#00ACC4' }: { color?: string }) {
  return (
    // nw-keep(svg-or-canvas): stroke fed by the caller's color prop (success mark)
    <Svg width={48} height={48} viewBox="0 0 48 48" fill="none">
      <Circle cx={24} cy={24} r={23} stroke={color} strokeWidth={2} fill="none" />
      <Path d="M15 24L21 30L33 18" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}
