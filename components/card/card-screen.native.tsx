import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useEffect, useState } from 'react';
import { Animated, Easing, ScrollView, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/ui/action-controls';
import { useToast } from '@/components/toast-provider';
import { useTabBarClearance } from '@/hooks/use-tab-bar-clearance';
import { OrigamiCard } from '@/components/card/origami-card.native';

/**
 * `/card`, native app only. Invites the user to create their card and starts
 * with account activation.
 */
export function CardScreen() {
  const insets = useSafeAreaInsets();
  const tabClearance = useTabBarClearance();
  const { toast } = useToast();

  // Copy and button rise in after the card lands.
  const reduced = useReducedMotion();
  const [rise] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) { rise.setValue(1); return; }
    const animation = Animated.timing(rise, {
      toValue: 1,
      duration: 600,
      delay: 350,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [rise, reduced]);
  const riseY = rise.interpolate({ inputRange: [0, 1], outputRange: [18, 0] });

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="flex-grow items-center justify-center px-[24px]"
      // nw-keep(measured-or-inset): safe-area top inset and clearance for the floating bottom bar
      contentContainerStyle={{ paddingTop: insets.top + 24, paddingBottom: tabClearance + 24 }}
    >
      <OrigamiCard />

      <Animated.View
        className="mt-[40px] w-full items-center"
        // nw-keep(animated): copy fades and rises in after the card
        style={{ opacity: rise, transform: [{ translateY: riseY }] }}
      >
        <Text className="mb-[12px] text-center font-pp-sans-bold text-[30px] leading-[36px] text-text">
          Create your private card
        </Text>
        <Text className="mb-[32px] max-w-[320px] text-center font-pp-sans text-[16px] leading-[23px] text-text-secondary">
          It takes about two minutes. Activate once, then start spending.
        </Text>

        <ActionButton
          onPress={() => toast({ title: 'Account activation is coming soon.' })}
          testID="card-activate-account"
          className="w-full max-w-[360px]"
        >
          Activate account
        </ActionButton>
      </Animated.View>
    </ScrollView>
  );
}
