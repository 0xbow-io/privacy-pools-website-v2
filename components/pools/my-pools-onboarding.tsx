// The My Pools cards for an account with nothing in the pools yet: how the
// pools work, a first-shield call to action and an empty activity state whose
// button puts the cursor in the Shield widget (Pat, 2026-12-02).
import { useCallback, type ReactNode } from 'react';
import { Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { AppIcon, type IconName as AppIconName } from '@/components/ui/app-icon';
import { ACTION_CARD_LABEL_TYPE, NEUTRAL_CONTROL_FACE, buttonInk, buttonSurface, COMPACT_BUTTON_FACE, BUTTON_LABEL } from '@/components/ui/action-card-styles';
import { SPLIT_MIN_WIDTH } from '@/components/home/explore-panel-context';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { requestShieldFocus } from '@/services/shield-focus';

/**
 * Select Shield and focus its amount. Beside the widget (split view) the
 * widget takes the request directly. Elsewhere (phones, where the cards sit
 * over the widget) open the widget first; the request waits for it to listen.
 */
export function useStartShielding(): () => void {
  const router = useRouter();
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  return useCallback(() => {
    // Only the home screen shows the widget beside the cards. Elsewhere (Portfolio)
    // a kept-alive home widget would take the request out of sight.
    const beside = Platform.OS === 'web' && width >= SPLIT_MIN_WIDTH && pathname === '/';
    if (beside && requestShieldFocus()) return;
    router.push({ pathname: '/', params: { action: 'shield' } });
    requestShieldFocus();
  }, [router, width, pathname]);
}

/** A rounded square holding one icon, the cards' leading mark. */
export function IconTile({ name, accent = false }: { name: AppIconName; accent?: boolean }) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  return (
    <View aria-hidden className={`h-[36px] w-[36px] shrink-0 items-center justify-center rounded-control border ${accent ? 'border-accent bg-accent-soft' : 'border-border bg-background-secondary'}`}>
      {/* nw-keep(data-color): icon color is a theme token into the AppIcon sink (no className path) */}
      <AppIcon name={name} size={18} color={accent ? colors.accent : colors.textSecondary} />
    </View>
  );
}

/** Title with a one-line subtitle, after an icon tile. */
export function CardHeading({ icon, title, subtitle, accent }: { icon: AppIconName; title: string; subtitle?: string; accent?: boolean }) {
  return (
    <View className="min-w-0 shrink flex-row items-center gap-[12px]">
      <IconTile name={icon} accent={accent} />
      <View className="min-w-0 shrink">
        <Text className="font-pp-sans-semi-bold text-[16px] leading-[22px] text-text" numberOfLines={1}>{title}</Text>
        {subtitle ? <Text className="font-pp-sans text-[13px] leading-[18px] text-text-secondary" numberOfLines={1}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

/** The primary call to action, in our action button style. */
export function PrimaryAction({ label, onPress, testID, icon }: { label: string; onPress: () => void; testID?: string; icon?: AppIconName }) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  return (
    <Pressable accessibilityRole="button" testID={testID} onPress={onPress}
      className={`flex-row items-center justify-center gap-[8px] rounded-control ${COMPACT_BUTTON_FACE} ${buttonSurface('primary', false)}`}>
      {/* nw-keep(data-color): icon color is a theme token into the AppIcon sink (no className path) */}
      {icon ? <AppIcon name={icon} size={16} color={colors.buttonActionText} /> : null}
      <Text className={`${BUTTON_LABEL} ${buttonInk('primary', false)}`}>{label}</Text>
    </Pressable>
  );
}

/** A neutral button with a trailing arrow ("Start shielding →"). */
export function ArrowAction({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable accessibilityRole="button" testID={testID} onPress={onPress} className={`directional-action ${NEUTRAL_CONTROL_FACE} gap-[6px]`}>
      <Text className={`${ACTION_CARD_LABEL_TYPE} text-text`}>{label}</Text>
      <Text accessible={false} aria-hidden className="directional-action-arrow font-pp-sans-medium text-[18px] leading-[20px] text-text">→</Text>
    </Pressable>
  );
}

const STEPS: { title: string; body: string }[] = [
  { title: 'Shield assets', body: 'Deposit into a pool to break the public link.' },
  { title: 'Earn privately', body: 'Yield pools keep earning while you stay private.' },
  { title: 'Send or withdraw', body: 'A zero-knowledge proof shows your funds are clean.' },
];

/** The three steps, the first marked as next for an account with nothing shielded. */
export function PrivacyPoolsSteps({ compact }: { compact: boolean }) {
  return (
    <View testID="privacy-pools-steps" className="gap-[12px] border-t border-dashed border-border pt-[16px]">
      <Text className="font-pp-sans-medium text-[12px] leading-[16px] tracking-[0.6px] text-text-muted">HOW PRIVACY POOLS WORK</Text>
      <View className={compact ? 'gap-[8px]' : 'flex-row gap-[12px]'}>
        {STEPS.map((step, index) => (
          <StepCard key={step.title} index={index} step={step} next={index === 0} compact={compact} />
        ))}
      </View>
    </View>
  );
}

function StepCard({ index, step, next, compact }: { index: number; step: { title: string; body: string }; next: boolean; compact: boolean }) {
  return (
    <View className={`${compact ? '' : 'flex-1'} gap-[6px] rounded-inner border px-[14px] py-[12px] ${next ? 'border-accent bg-accent-soft' : 'border-border bg-background-secondary'}`}>
      <View className="flex-row items-center justify-between gap-[8px]">
        <Text className={`font-pp-sans-medium text-[11px] leading-[16px] tracking-[0.6px] ${next ? 'text-accent' : 'text-text-muted'}`}>STEP {String(index + 1).padStart(2, '0')}</Text>
        {next ? <Text className="rounded-pill bg-accent-soft px-[8px] py-[1px] font-pp-sans-medium text-[11px] leading-[16px] text-accent">Next</Text> : null}
      </View>
      <Text className="font-pp-sans-semi-bold text-[14px] leading-[20px] text-text">{step.title}</Text>
      <Text className="font-pp-sans text-[13px] leading-[18px] text-text-secondary">{step.body}</Text>
    </View>
  );
}

/** My transactions with nothing in it yet. */
export function NoPrivateActivity({ action }: { action?: ReactNode }) {
  return (
    <View testID="no-private-activity" className="items-center gap-[10px] px-[16px] py-[32px]">
      <IconTile name="layers-intersect" />
      <Text className="font-pp-sans-semi-bold text-[15px] leading-[22px] text-text">No private activity yet</Text>
      <Text className="max-w-[340px] text-center font-pp-sans text-[13px] leading-[19px] text-text-secondary">
        Your deposits, private transfers and withdrawals will show up here.
      </Text>
      {action ? <View className="pt-[6px]">{action}</View> : null}
    </View>
  );
}

/**
 * One sign-in for the whole page while the session is locked. The balance and
 * the activity below both wait on it, so neither card carries its own button.
 */
export function UnlockBanner({ retry, onPress }: { retry: boolean; onPress: () => void }) {
  return (
    <View testID="unlock-banner" className="flex-row flex-wrap items-center justify-between gap-[12px] rounded-card border border-border bg-card-background px-[16px] py-[12px]">
      <CardHeading icon="lock" title={retry ? 'Could not load your account' : 'Sign in to sync'}
        subtitle={retry ? 'Try again to load your balance and activity.' : 'Your balance and activity load after you sign in.'} />
      <PrimaryAction testID="unlock-banner-action" label={retry ? 'Retry' : 'Sign in'} onPress={onPress} />
    </View>
  );
}
