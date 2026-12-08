/** Pure design-system tokens, shared by the app and CSS/native generator. */
export type ColorScheme = 'light' | 'dark';

/** Leaf green, softened from study 06 for positive status and deposit indicators. */
export const PositiveColors: Record<ColorScheme, string> = { light: '#2D7D20', dark: '#65DC45' };

// Brand accents share the CTA hue; dark-mode text uses a lighter tone for visual brightness.
export const BrandColors: Record<ColorScheme, string> = { light: '#0074E8', dark: '#4DA6FF' };

export const Colors = {
  light: {
    text: '#161616',
    textSecondary: '#4A4A4A',
    textMuted: '#646460',
    textLight: '#6E6E6E',
    background: '#FAFAF9',
    backgroundSecondary: '#EDEDEB',
    tint: '#161616',
    icon: '#6E6E6E',
    tabIconDefault: '#8A8A8A',
    tabIconSelected: '#161616',
    border: '#E4E4E2',
    borderLight: '#EEEEEC',
    controlBorder: '#B8B8B3',
    controlSurface: '#FFFFFF',
    controlPressed: '#CBCBC6',
    buttonDisabled: '#E4E4E2',
    buttonDisabledText: '#62625F',
    cardBackground: '#FFFFFF',
    selectionSurface: '#DCDCD8',
    // Ink-inverted CTA — the one place the theme goes full contrast.
    buttonPrimary: '#161616',
    buttonPrimaryText: '#FFFFFF',
    buttonPrimaryPressed: '#383838',
    buttonAction: BrandColors.light,
    buttonActionText: '#FFFFFF',
    buttonActionPressed: '#0064CC',
    accent: BrandColors.light,
    primary: '#161616',
    primaryPressed: '#000000',
    primarySoft: 'rgba(0, 0, 0, 0.05)',
    accentSoft: 'rgba(0, 116, 232, 0.10)',
    surfaceRaised: '#F3F3F0',
    menuBackground: '#FFFFFF',
    outputSurface: '#F5F5F2',
    outputControlSurface: '#D5D5D0',
    success: PositiveColors.light,
    successBg: 'rgba(45, 125, 32, 0.10)',
    warning: '#877100',
    warningBg: 'rgba(135, 113, 0, 0.10)',
    actionDangerBg: '#FFE6E4',
    actionWarningBg: '#FFF1BF',
    actionSuccessBg: '#E4F6DC',
    actionDangerIcon: '#B3402F',
    noticeWarningBg: 'rgba(135, 113, 0, 0.14)',
    noticeDangerBg: 'rgba(179, 64, 47, 0.14)',
    noticeSuccessBg: 'rgba(45, 125, 32, 0.14)',
    danger: '#B3402F',
    dangerBg: '#F9E7E2',
    overlay: 'rgba(0, 0, 0, 0.60)',
  },
  dark: {
    text: '#FFFFFF',
    textSecondary: '#B8B8B8',
    textMuted: '#979797',
    textLight: '#A7A7A7',
    background: '#181818',
    backgroundSecondary: '#181818',
    tint: '#FFFFFF',
    icon: '#B8B8B8',
    tabIconDefault: '#979797',
    tabIconSelected: '#FFFFFF',
    border: 'rgba(255, 255, 255, 0.07)',
    borderLight: 'rgba(255, 255, 255, 0.04)',
    controlBorder: '#6D6D6D',
    controlSurface: '#3A3A3A',
    controlPressed: '#494949',
    buttonDisabled: '#3A3A3A',
    buttonDisabledText: '#A7A7A7',
    cardBackground: '#212121',
    selectionSurface: '#373737',
    buttonPrimary: '#FFFFFF',
    buttonPrimaryText: '#111111',
    buttonPrimaryPressed: '#D9D9D9',
    buttonAction: '#0072E5',
    buttonActionText: '#FFFFFF',
    buttonActionPressed: '#0062C7',
    accent: BrandColors.dark,
    primary: '#FFFFFF',
    primaryPressed: '#CFCFCF',
    primarySoft: 'rgba(255, 255, 255, 0.08)',
    accentSoft: 'rgba(77, 166, 255, 0.12)',
    surfaceRaised: '#2A2A2A',
    menuBackground: '#313131',
    outputSurface: '#313131',
    outputControlSurface: '#181818',
    success: PositiveColors.dark,
    successBg: 'rgba(101, 220, 69, 0.14)',
    warning: '#FFD600',
    warningBg: 'rgba(255, 214, 0, 0.12)',
    actionDangerBg: '#4B2326',
    actionWarningBg: '#453711',
    actionSuccessBg: '#203C20',
    actionDangerIcon: '#F25951',
    noticeWarningBg: 'rgba(255, 214, 0, 0.17)',
    noticeDangerBg: 'rgba(224, 141, 133, 0.18)',
    noticeSuccessBg: 'rgba(101, 220, 69, 0.19)',
    danger: '#E08D85',
    dangerBg: 'rgba(224, 141, 133, 0.12)',
    overlay: 'rgba(0, 0, 0, 0.60)',
  },
};

// Sample the mark TokenNetworkIcon renders, before the network badge. Vector
// colors are authored fills. Raster colors are RGB samples from assets/images/tokens.
type ChartSwatch = Readonly<Record<ColorScheme, string>>;
export const PoolChartColors: Readonly<Record<string, ChartSwatch | undefined>> = {
  ETH: { light: '#627EEA', dark: '#627EEA' },
  USDC: { light: '#0A52BE', dark: '#0A52BE' },
  USDT: { light: '#009393', dark: '#009393' },
  WETH: { light: '#EC1C79', dark: '#EC1C79' },
  CBTC: { light: '#F7931A', dark: '#F7931A' },
  BNB: { light: '#F0B90B', dark: '#F0B90B' },
  U: { light: '#A28C30', dark: '#E2CC70' },
  USDG: { light: '#C7E36C', dark: '#C7E36C' },
  FDUSD: { light: '#000000', dark: '#4AF9B4' },
  DAI: { light: '#F5AC37', dark: '#F5AC37' },
  ETC: { light: '#3AB83A', dark: '#3AB83A' },
  SUI: { light: '#4DA2FF', dark: '#4DA2FF' },
  XLM: { light: '#0F0F0F', dark: '#FFFFFF' },
};

// Token identity survives, but desaturated to sit on the neutral canvas.
const monoHuesDark = {
  ETH: { fg: '#A9B4C9', bg: 'rgba(140, 160, 200, 0.12)' },
  USDC: { fg: '#9FBEDD', bg: 'rgba(100, 150, 200, 0.10)' },
  USDT: { fg: '#A8CBA4', bg: 'rgba(93, 155, 85, 0.10)' },
  DAI: { fg: '#D5BE93', bg: 'rgba(220, 180, 110, 0.10)' },
};

const monoHuesLight = {
  ETH: { fg: '#5A6B8C', bg: 'rgba(90, 107, 140, 0.08)' },
  USDC: { fg: '#3A6EA5', bg: 'rgba(58, 110, 165, 0.08)' },
  USDT: { fg: '#47763F', bg: 'rgba(71, 118, 63, 0.08)' },
  DAI: { fg: '#8A6D2F', bg: 'rgba(138, 109, 47, 0.10)' },
};

export type ThemeColorSet = typeof Colors;
export type ThemeColorTokens = ThemeColorSet['light'];
export type TokenHue = { fg: string; bg: string };
export const TokenHues: Record<ColorScheme, Record<string, TokenHue>> = {
  light: monoHuesLight, dark: monoHuesDark,
};

/**
 * The NINE font aliases — the exact face-selection contract (never
 * family+weight emulation). Typed so `ThemeAccess.font('semibold')` (typo)
 * fails typecheck instead of returning undefined at runtime.
 */
export type ThemeFontAlias =
  | 'regular'
  | 'medium'
  | 'semiBold'
  | 'bold'
  | 'sans'
  | 'sansMedium'
  | 'sansSemiBold'
  | 'sansBold'
  | 'mono';

// One type family across themes, including legacy UI and numeric aliases.
export const FontFaces: Record<ThemeFontAlias, string> = {
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semiBold: 'Geist_600SemiBold',
  bold: 'Geist_700Bold',
  sans: 'Geist_400Regular',
  sansMedium: 'Geist_500Medium',
  sansSemiBold: 'Geist_600SemiBold',
  sansBold: 'Geist_700Bold',
  mono: 'Geist_500Medium',
};

/** Application shells, inset panels and controls; pill remains for landing artwork. */
export const Radii = { card: 16, inner: 12, control: 8, pill: 999 };
export const Glow = { light: '#9A9A96', dark: '#FFFFFF' };

/** Yield is a brand accent; success indicators retain the separate positive palette. */
export const YieldColors = BrandColors;
// Darker shade of the light chart stroke (#0074E8) for small labels on its tint.
export const ChartPillInk = { light: '#0052A4', dark: BrandColors.dark };
