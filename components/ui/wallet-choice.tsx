import { useState } from 'react';
import { AppIcon, type IconName } from './app-icon';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { ProgressIndicator } from './progress-indicator';
import { Image, Text, View, type ImageSourcePropType } from 'react-native';
import { MenuOption, optionLabelColor } from './menu-controls';

export function WalletChoice({ label, detail, error, disabled, busy, onPress, icon, localIcon, installed, glyph = "wallet" }: {
  icon?: string; localIcon?: ImageSourcePropType; installed?: boolean; glyph?: IconName;
  label: string; detail: string; error?: string | null; disabled?: boolean; busy: boolean; onPress: () => void;
}) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const [failedIcon, setFailedIcon] = useState<string | null>(null);
  const uri = icon?.trim();
  // Extension metadata stays in an image element. Only self-contained image
  // URIs are eligible, so opening the picker makes no wallet-logo requests.
  const source = localIcon ?? (uri && /^data:image\/(png|webp|svg\+xml|jpeg)[;,]/i.test(uri) && uri !== failedIcon ? { uri } : undefined);
  return <MenuOption onPress={onPress} disabled={disabled} accessibilityState={{ busy }}
    className="min-h-[64px] border border-border-light bg-background px-[12px] py-[10px] min-[541px]:min-h-[68px] min-[541px]:px-[16px]">
    <View accessible={false} aria-hidden className="h-[36px] w-[36px] shrink-0 items-center justify-center overflow-hidden rounded-control bg-card-background">
      {/* nw-keep(platform-css): RN Web sets bundled image dimensions inline, overriding width and height classes. */}
      {source ? <Image source={source} style={{ width: 28, height: 28 }} resizeMode="contain" onError={() => setFailedIcon(uri ?? null)} />
        : <AppIcon name={glyph} size={20} color={colors.textSecondary} />}
    </View>
    <View className="min-w-0 flex-1">
      <Text className={`font-pp-sans-semi-bold text-[16px] leading-[22px] ${optionLabelColor(!!disabled && !busy)}`}>{label}</Text>
      <Text className="font-pp-sans text-[13px] leading-[18px] text-text-secondary">{detail}</Text>
      {error && <Text accessibilityRole="alert" className="font-pp-sans text-[13px] leading-[18px] text-danger">{error}</Text>}
    </View>
    {installed && !busy && <View className="rounded-control bg-background-secondary px-[7px] py-[4px]">
      <Text className="font-pp-sans-medium text-[11px] leading-[16px] text-text-secondary">Installed</Text>
    </View>}
    {/* nw-keep(data-color): busy and disclosure glyphs use the secondary theme ink. */}
    {busy ? <ProgressIndicator label="Connecting wallet" color={colors.textMuted} />
      : <AppIcon name="chevron-right" size={16} color={colors.textMuted} />}
  </MenuOption>;
}
