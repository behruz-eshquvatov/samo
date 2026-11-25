import { Platform } from 'react-native';

/**
 * Unified Typography Tokens matching the Safar startup/onboarding aesthetic:
 * - Syne_800ExtraBold / Syne_700Bold for headings, titles, brand names, and primary CTAs
 * - Inter_400Regular / 500 / 600 / 700 for body copy, labels, and metadata
 */
export const Typography = {
  display: Platform.select({
    web: '"Syne_800ExtraBold", "Syne", sans-serif',
    default: 'Syne_800ExtraBold',
  }),
  displayBold: Platform.select({
    web: '"Syne_700Bold", "Syne", sans-serif',
    default: 'Syne_700Bold',
  }),
  body: Platform.select({
    web: '"Inter_400Regular", "Inter", sans-serif',
    default: 'Inter_400Regular',
  }),
  bodyMedium: Platform.select({
    web: '"Inter_500Medium", "Inter", sans-serif',
    default: 'Inter_500Medium',
  }),
  bodySemiBold: Platform.select({
    web: '"Inter_600SemiBold", "Inter", sans-serif',
    default: 'Inter_600SemiBold',
  }),
  bodyBold: Platform.select({
    web: '"Inter_700Bold", "Inter", sans-serif',
    default: 'Inter_700Bold',
  }),
};
