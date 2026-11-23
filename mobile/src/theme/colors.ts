/**
 * Safar Design System — shadcn/ui Inspired Aesthetic
 * Precision-crafted Zinc & Slate palette with authentic Silk Road accents.
 * Clean 1px borders, subtle surface elevations, tabular typography, and pristine contrast.
 */

export const Colors = {
  // Light Mode — shadcn Zinc Light
  day: {
    // Core Semantic Tokens
    background: '#FFFFFF',
    foreground: '#09090B',
    card: '#FFFFFF',
    cardForeground: '#09090B',
    popover: '#FFFFFF',
    popoverForeground: '#09090B',

    primary: '#09090B',              // Deep Zinc 950 (shadcn primary button/badge)
    onPrimary: '#FAFAFA',
    primaryContainer: '#F4F4F5',     // Zinc 100
    onPrimaryContainer: '#18181B',

    secondary: '#0F172A',            // Deep Slate
    onSecondary: '#FAFAFA',
    secondaryContainer: '#F1F5F9',   // Slate 100
    onSecondaryContainer: '#0F172A',

    tertiary: '#B45309',             // Amber 700
    onTertiary: '#FFFFFF',
    tertiaryContainer: '#FEF3C7',    // Amber 100
    onTertiaryContainer: '#78350F',

    error: '#EF4444',                // Red 500
    onError: '#FFFFFF',
    errorContainer: '#FEE2E2',
    onErrorContainer: '#991B1B',

    success: '#10B981',              // Emerald 500
    onSuccess: '#FFFFFF',
    successContainer: '#D1FAE5',
    onSuccessContainer: '#065F46',

    // Surface & Border Hierarchy
    surface: '#FFFFFF',
    onSurface: '#09090B',
    surfaceVariant: '#F4F4F5',
    onSurfaceVariant: '#71717A',     // Zinc 500

    surfaceContainerLowest: '#FFFFFF',
    surfaceContainerLow: '#FAFAFA',
    surfaceContainer: '#F4F4F5',
    surfaceContainerHigh: '#E4E4E7',
    surfaceContainerHighest: '#D4D4D8',

    border: '#E4E4E7',               // Zinc 200 (crisp 1px border)
    input: '#E4E4E7',
    ring: '#18181B',
    outline: '#E4E4E7',
    outlineVariant: '#F4F4F5',

    inverseSurface: '#18181B',
    inverseOnSurface: '#FAFAFA',
    inversePrimary: '#FAFAFA',

    // Travel & Accent Brand Roles
    brandPrimary: '#0F172A',
    brandSecondary: '#0284C7',       // Sky 600
    brandSoft: '#F1F5F9',
    accentGold: '#D97706',           // Amber 600
    accentGoldBg: '#FEF3C7',
    textPrimary: '#09090B',
    textSecondary: '#71717A',
    bgPrimary: '#FAFAFA',
    bgSurface: '#FFFFFF',
    bgSubtle: '#F4F4F5',
  },

  // Dark Mode — shadcn Zinc Dark
  night: {
    // Core Semantic Tokens
    background: '#09090B',           // Zinc 950
    foreground: '#FAFAFA',
    card: '#121215',
    cardForeground: '#FAFAFA',
    popover: '#09090B',
    popoverForeground: '#FAFAFA',

    primary: '#FAFAFA',              // Pure Zinc 50
    onPrimary: '#18181B',
    primaryContainer: '#27272A',     // Zinc 800
    onPrimaryContainer: '#FAFAFA',

    secondary: '#38BDF8',            // Sky 400
    onSecondary: '#082F49',
    secondaryContainer: '#1E293B',   // Slate 800
    onSecondaryContainer: '#E2E8F0',

    tertiary: '#F59E0B',             // Amber 500
    onTertiary: '#451A03',
    tertiaryContainer: '#2D1B02',
    onTertiaryContainer: '#FDE68A',

    error: '#F87171',
    onError: '#450A0A',
    errorContainer: '#7F1D1D',
    onErrorContainer: '#FECACA',

    success: '#34D399',
    onSuccess: '#064E3B',
    successContainer: '#065F46',
    onSuccessContainer: '#A7F3D0',

    // Surface & Border Hierarchy
    surface: '#09090B',
    onSurface: '#FAFAFA',
    surfaceVariant: '#27272A',
    onSurfaceVariant: '#A1A1AA',     // Zinc 400

    surfaceContainerLowest: '#09090B',
    surfaceContainerLow: '#121215',
    surfaceContainer: '#18181B',
    surfaceContainerHigh: '#27272A',
    surfaceContainerHighest: '#3F3F46',

    border: '#27272A',               // Zinc 800 (crisp 1px border)
    input: '#27272A',
    ring: '#D4D4D8',
    outline: '#27272A',
    outlineVariant: '#3F3F46',

    inverseSurface: '#FAFAFA',
    inverseOnSurface: '#18181B',
    inversePrimary: '#09090B',

    // Travel & Accent Brand Roles
    brandPrimary: '#FAFAFA',
    brandSecondary: '#38BDF8',
    brandSoft: '#27272A',
    accentGold: '#F59E0B',
    accentGoldBg: '#2D1B02',
    textPrimary: '#FAFAFA',
    textSecondary: '#A1A1AA',
    bgPrimary: '#09090B',
    bgSurface: '#121215',
    bgSubtle: '#18181B',
  },

  // Map & Wayfinding Tokens
  map: {
    tileBaseDay: '#F4F4F5',
    tileBaseNight: '#09090B',
    tileBase: '#F4F4F5',
    waterDay: '#BAE6FD',
    waterNight: '#0369A1',
    water: '#BAE6FD',
    routeActive: '#0F172A',
    routeActiveNight: '#38BDF8',
    routeAlt: '#A1A1AA',
    pinB2B: '#F59E0B',
  },

  // Semantic Status Tokens
  status: {
    success: '#10B981',
    successLight: '#D1FAE5',
    warning: '#F59E0B',
    warningLight: '#FEF3C7',
    danger: '#EF4444',
    dangerLight: '#FEE2E2',
  },

  // Clean Geometry Scales
  shape: {
    none: 0,
    xs: 4,      // badges, small tags
    s: 6,       // inputs, small buttons
    m: 8,       // standard buttons, dropdowns
    l: 12,      // cards, dialogs
    xl: 16,     // large feature cards
    xxl: 24,    // modal bottom sheets
    full: 999,  // circular pills
  },

  // Spacing Scale
  spacing: {
    none: 0,
    xxs: 4,
    xs: 8,
    s: 12,
    m: 16,
    l: 20,
    xl: 24,
    xxl: 32,
    xxxl: 48,
  },

  // Crisp Subtle Shadows (shadcn-like)
  shadow: {
    sm: {
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.05,
      shadowRadius: 2,
      elevation: 1,
    },
    md: {
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.08,
      shadowRadius: 6,
      elevation: 2,
    },
    lg: {
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.12,
      shadowRadius: 12,
      elevation: 4,
    },
  },
} as const;

export type ThemeColors = typeof Colors.day;
export type M3ShapeTokens = typeof Colors.shape;
export type M3SpacingTokens = typeof Colors.spacing;
