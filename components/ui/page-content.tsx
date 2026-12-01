import { View, type ViewProps } from 'react-native';
import { PAGE_CONTENT_MAX_WIDTH } from '@/services/page-layout';

/** Page-wide content aligns with the My Pools workspace; outer scroll views own gutters. */
export function PageContent({ className = '', style, ...props }: ViewProps) {
  // nw-keep(measured-or-inset): shared numeric width also drives measured responsive layouts.
  return <View {...props} testID={props.testID ?? 'page-content'} className={`mx-auto w-full grow ${className}`} style={[{ maxWidth: PAGE_CONTENT_MAX_WIDTH }, style]} />;
}
