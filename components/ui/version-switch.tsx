import { COMPACT_NAV_FACE, NAV_SEGMENT_INTERACTION, NAV_SEGMENT_LABEL, NAV_SEGMENT_THUMB, COMPACT_NAV_TRACK } from './navbar-segment-styles';
import { View, Text, Pressable, Platform, Linking } from 'react-native';

import { V1_URL, hostOf } from '@/config/site-urls';

export { V1_URL };

/** V1 opens the legacy site. V2 marks the current site. */
export function VersionSwitch() {
  const linkProps =
    Platform.OS === 'web'
      ? ({ href: V1_URL, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } as object)
      : { onPress: () => Linking.openURL(V1_URL) };

  return (
    <View
      testID="version-switch"
      accessibilityLabel="Privacy Pools version"
      className={`ml-[6px] shrink-0 ${COMPACT_NAV_TRACK}`}
    >
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Privacy Pools V1, opens ${hostOf(V1_URL)}`}
        className={`${COMPACT_NAV_FACE} ${NAV_SEGMENT_INTERACTION} header-touch-target px-[10px]`}
        // nw-keep(platform-css): the spread carries only link props (href on web, onPress on native), no style.
        {...linkProps}
      >
        <Text className={`${NAV_SEGMENT_LABEL} text-text-secondary`}>V1</Text>
      </Pressable>
      <View
        accessibilityLabel="Privacy Pools V2, current site"
        className={`${COMPACT_NAV_FACE} ${NAV_SEGMENT_THUMB} px-[10px]`}
      >
        <Text className={`${NAV_SEGMENT_LABEL} text-text`}>V2</Text>
      </View>
    </View>
  );
}
