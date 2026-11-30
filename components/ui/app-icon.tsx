import { memo } from 'react';
import { Colors } from '@/constants/theme';
import { Platform } from 'react-native';
import type { SvgProps } from 'react-native-svg';
import IconAdjustmentsHorizontal from '@tabler/icons-react-native/IconAdjustmentsHorizontal';
import IconAlertCircle from '@tabler/icons-react-native/IconAlertCircle';
import IconAlertCircleFilled from '@tabler/icons-react-native/IconAlertCircleFilled';
import IconAlertTriangle from '@tabler/icons-react-native/IconAlertTriangle';
import IconAlertTriangleFilled from '@tabler/icons-react-native/IconAlertTriangleFilled';
import IconArrowDown from '@tabler/icons-react-native/IconArrowDown';
import IconArrowLeft from '@tabler/icons-react-native/IconArrowLeft';
import IconArrowRight from '@tabler/icons-react-native/IconArrowRight';
import IconArrowUp from '@tabler/icons-react-native/IconArrowUp';
import IconArrowsLeftRight from '@tabler/icons-react-native/IconArrowsLeftRight';
import IconArrowsUpDown from '@tabler/icons-react-native/IconArrowsUpDown';
import IconAward from '@tabler/icons-react-native/IconAward';
import IconBell from '@tabler/icons-react-native/IconBell';
import IconBellFilled from '@tabler/icons-react-native/IconBellFilled';
import IconBolt from '@tabler/icons-react-native/IconBolt';
import IconBug from '@tabler/icons-react-native/IconBug';
import IconCaretDownFilled from '@tabler/icons-react-native/IconCaretDownFilled';
import IconCaretRightFilled from '@tabler/icons-react-native/IconCaretRightFilled';
import IconCash from '@tabler/icons-react-native/IconCash';
import IconChartBar from '@tabler/icons-react-native/IconChartBar';
import IconChartPie from '@tabler/icons-react-native/IconChartPie';
import IconCheck from '@tabler/icons-react-native/IconCheck';
import IconCoinOff from '@tabler/icons-react-native/IconCoinOff';
import IconChecks from '@tabler/icons-react-native/IconChecks';
import IconSelector from '@tabler/icons-react-native/IconSelector';
import IconChevronDown from '@tabler/icons-react-native/IconChevronDown';
import IconChevronLeft from '@tabler/icons-react-native/IconChevronLeft';
import IconChevronRight from '@tabler/icons-react-native/IconChevronRight';
import IconChevronUp from '@tabler/icons-react-native/IconChevronUp';
import IconCircle from '@tabler/icons-react-native/IconCircle';
import IconCircleArrowDownFilled from '@tabler/icons-react-native/IconCircleArrowDownFilled';
import IconCircleArrowUpFilled from '@tabler/icons-react-native/IconCircleArrowUpFilled';
import IconCircleCheck from '@tabler/icons-react-native/IconCircleCheck';
import IconCircleCheckFilled from '@tabler/icons-react-native/IconCircleCheckFilled';
import IconCircleDotFilled from '@tabler/icons-react-native/IconCircleDotFilled';
import IconCirclePlus from '@tabler/icons-react-native/IconCirclePlus';
import IconCircleXFilled from '@tabler/icons-react-native/IconCircleXFilled';
import IconClock from '@tabler/icons-react-native/IconClock';
import IconCloudDownload from '@tabler/icons-react-native/IconCloudDownload';
import IconCloudUpload from '@tabler/icons-react-native/IconCloudUpload';
import IconCode from '@tabler/icons-react-native/IconCode';
import IconCompass from '@tabler/icons-react-native/IconCompass';
import IconCopy from '@tabler/icons-react-native/IconCopy';
import IconCreditCard from '@tabler/icons-react-native/IconCreditCard';
import IconCreditCardFilled from '@tabler/icons-react-native/IconCreditCardFilled';
import IconDeviceMobile from '@tabler/icons-react-native/IconDeviceMobile';
import IconDots from '@tabler/icons-react-native/IconDots';
import IconDownload from '@tabler/icons-react-native/IconDownload';
import IconDroplet from '@tabler/icons-react-native/IconDroplet';
import IconDropletFilled from '@tabler/icons-react-native/IconDropletFilled';
import IconEdit from '@tabler/icons-react-native/IconEdit';
import IconExternalLink from '@tabler/icons-react-native/IconExternalLink';
import IconEye from '@tabler/icons-react-native/IconEye';
import IconEyeOff from '@tabler/icons-react-native/IconEyeOff';
import IconFileText from '@tabler/icons-react-native/IconFileText';
import IconFingerprint from '@tabler/icons-react-native/IconFingerprint';
import IconFlame from '@tabler/icons-react-native/IconFlame';
import IconGasStation from '@tabler/icons-react-native/IconGasStation';
import IconGift from '@tabler/icons-react-native/IconGift';
import IconGiftFilled from '@tabler/icons-react-native/IconGiftFilled';
import IconHelpCircle from '@tabler/icons-react-native/IconHelpCircle';
import IconHome from '@tabler/icons-react-native/IconHome';
import IconIdBadge from '@tabler/icons-react-native/IconIdBadge';
import { InfoIcon } from './info-icon';
import IconInfoCircle from '@tabler/icons-react-native/IconInfoCircle';
import IconKey from '@tabler/icons-react-native/IconKey';
import IconKeyFilled from '@tabler/icons-react-native/IconKeyFilled';
import IconLayersIntersect from '@tabler/icons-react-native/IconLayersIntersect';
import IconLayoutGrid from '@tabler/icons-react-native/IconLayoutGrid';
import IconLeaf from '@tabler/icons-react-native/IconLeaf';
import IconLink from '@tabler/icons-react-native/IconLink';
import IconList from '@tabler/icons-react-native/IconList';
import IconLock from '@tabler/icons-react-native/IconLock';
import IconLogin from '@tabler/icons-react-native/IconLogin';
import IconLogout from '@tabler/icons-react-native/IconLogout';
import IconMail from '@tabler/icons-react-native/IconMail';
import IconMessageDots from '@tabler/icons-react-native/IconMessageDots';
import IconMinus from '@tabler/icons-react-native/IconMinus';
import IconMoon from '@tabler/icons-react-native/IconMoon';
import IconPencil from '@tabler/icons-react-native/IconPencil';
import IconPlanet from '@tabler/icons-react-native/IconPlanet';
import IconPlus from '@tabler/icons-react-native/IconPlus';
import IconQrcode from '@tabler/icons-react-native/IconQrcode';
import IconReceipt from '@tabler/icons-react-native/IconReceipt';
import IconRefresh from '@tabler/icons-react-native/IconRefresh';
import IconSearch from '@tabler/icons-react-native/IconSearch';
import IconSend from '@tabler/icons-react-native/IconSend';
import IconServer from '@tabler/icons-react-native/IconServer';
import IconSettings from '@tabler/icons-react-native/IconSettings';
import IconShare2 from '@tabler/icons-react-native/IconShare2';
import IconShield from '@tabler/icons-react-native/IconShield';
import IconShieldCheck from '@tabler/icons-react-native/IconShieldCheck';
import IconShieldCheckFilled from '@tabler/icons-react-native/IconShieldCheckFilled';
import IconSitemap from '@tabler/icons-react-native/IconSitemap';
import IconSquare from '@tabler/icons-react-native/IconSquare';
import IconSquareCheckFilled from '@tabler/icons-react-native/IconSquareCheckFilled';
import IconSun from '@tabler/icons-react-native/IconSun';
import IconTrash from '@tabler/icons-react-native/IconTrash';
import IconTrendingUp from '@tabler/icons-react-native/IconTrendingUp';
import IconUser from '@tabler/icons-react-native/IconUser';
import IconUserCircle from '@tabler/icons-react-native/IconUserCircle';
import IconUserPlus from '@tabler/icons-react-native/IconUserPlus';
import IconUsers from '@tabler/icons-react-native/IconUsers';
import IconWallet from '@tabler/icons-react-native/IconWallet';
import IconWifi from '@tabler/icons-react-native/IconWifi';
import IconWorld from '@tabler/icons-react-native/IconWorld';
import IconX from '@tabler/icons-react-native/IconX';

// Closed, statically imported set: no font loading or action-dependent downloads.
const neutralForegrounds = new Set<string>(Object.values(Colors).flatMap(colors =>
  [colors.textSecondary, colors.textMuted, colors.textLight, colors.icon]));

const icons = {
  'adjustments-horizontal': IconAdjustmentsHorizontal,
  'alert-circle': IconAlertCircle,
  'alert-circle-filled': IconAlertCircleFilled,
  'alert-triangle': IconAlertTriangle,
  'alert-triangle-filled': IconAlertTriangleFilled,
  'arrow-down': IconArrowDown,
  'arrow-left': IconArrowLeft,
  'arrow-right': IconArrowRight,
  'arrow-up': IconArrowUp,
  'arrows-left-right': IconArrowsLeftRight,
  'arrows-up-down': IconArrowsUpDown,
  'award': IconAward,
  'bell': IconBell,
  'bell-filled': IconBellFilled,
  'bolt': IconBolt,
  'bug': IconBug,
  'caret-down-filled': IconCaretDownFilled,
  'caret-right-filled': IconCaretRightFilled,
  'cash': IconCash,
  'chart-bar': IconChartBar,
  'chart-pie': IconChartPie,
  'check': IconCheck,
  'checks': IconChecks,
  'coin-off': IconCoinOff,
  'selector': IconSelector,
  'chevron-down': IconChevronDown,
  'chevron-left': IconChevronLeft,
  'chevron-right': IconChevronRight,
  'chevron-up': IconChevronUp,
  'circle': IconCircle,
  'circle-arrow-down-filled': IconCircleArrowDownFilled,
  'circle-arrow-up-filled': IconCircleArrowUpFilled,
  'circle-check': IconCircleCheck,
  'circle-check-filled': IconCircleCheckFilled,
  'circle-dot-filled': IconCircleDotFilled,
  'circle-plus': IconCirclePlus,
  'circle-x-filled': IconCircleXFilled,
  'clock': IconClock,
  'cloud-download': IconCloudDownload,
  'cloud-upload': IconCloudUpload,
  'code': IconCode,
  'compass': IconCompass,
  'copy': IconCopy,
  'credit-card': IconCreditCard,
  'credit-card-filled': IconCreditCardFilled,
  'device-mobile': IconDeviceMobile,
  'dots': IconDots,
  'download': IconDownload,
  'droplet': IconDroplet,
  'droplet-filled': IconDropletFilled,
  'edit': IconEdit,
  'external-link': IconExternalLink,
  'eye': IconEye,
  'eye-off': IconEyeOff,
  'file-text': IconFileText,
  'fingerprint': IconFingerprint,
  'flame': IconFlame,
  'gas-station': IconGasStation,
  'gift': IconGift,
  'gift-filled': IconGiftFilled,
  'help-circle': IconHelpCircle,
  'home': IconHome,
  'id-badge': IconIdBadge,
  'info-circle': IconInfoCircle,
  'info-circle-filled': InfoIcon,
  'key': IconKey,
  'key-filled': IconKeyFilled,
  'layers-intersect': IconLayersIntersect,
  'layout-grid': IconLayoutGrid,
  'leaf': IconLeaf,
  'link': IconLink,
  'list': IconList,
  'lock': IconLock,
  'login': IconLogin,
  'logout': IconLogout,
  'mail': IconMail,
  'message-dots': IconMessageDots,
  'minus': IconMinus,
  'moon': IconMoon,
  'pencil': IconPencil,
  'planet': IconPlanet,
  'plus': IconPlus,
  'qrcode': IconQrcode,
  'receipt': IconReceipt,
  'refresh': IconRefresh,
  'search': IconSearch,
  'send': IconSend,
  'server': IconServer,
  'settings': IconSettings,
  'share2': IconShare2,
  'shield': IconShield,
  'shield-check': IconShieldCheck,
  'shield-check-filled': IconShieldCheckFilled,
  'sitemap': IconSitemap,
  'square': IconSquare,
  'square-check-filled': IconSquareCheckFilled,
  'sun': IconSun,
  'trash': IconTrash,
  'trending-up': IconTrendingUp,
  'user': IconUser,
  'user-circle': IconUserCircle,
  'user-plus': IconUserPlus,
  'users': IconUsers,
  'wallet': IconWallet,
  'wifi': IconWifi,
  'world': IconWorld,
  'x': IconX,
} as const;

export type IconName = keyof typeof icons;
export type AppIconProps = Omit<SvgProps, 'width' | 'height' | 'children'> & { name: IconName; size?: number };

/** Shared icon geometry; the parent control owns its label and hit target. */
export const AppIcon = memo(function AppIcon({ name, size = 20, style, accessibilityLabel, ...props }: AppIconProps) {
  const Icon = icons[name];
  const neutral = Platform.OS === 'web' && typeof props.color === 'string' && neutralForegrounds.has(props.color);
  return <Icon data-icon={name} size={size} strokeWidth={1.8}
    {...(Platform.OS === 'web'
      ? { 'data-interaction-foreground': neutral ? 'neutral' : undefined, role: accessibilityLabel ? 'img' as const : undefined, 'aria-label': accessibilityLabel, 'aria-hidden': accessibilityLabel ? undefined : true }
      : { accessible: Boolean(accessibilityLabel), accessibilityRole: accessibilityLabel ? 'image' as const : undefined, accessibilityLabel })}
    // nw-keep(third-party-style-api): fixed SVG geometry and inline text alignment.
    style={[{ flexShrink: 0 }, Platform.OS === 'web' ? { verticalAlign: 'middle', ...(neutral ? { color: props.color } : {}) } as SvgProps['style'] : undefined, style]}
    {...props} color={neutral ? 'currentColor' : props.color} />;
});
