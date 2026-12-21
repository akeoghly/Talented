import { Linking, Text, View } from 'react-native';
import { LEGAL_PATHS } from '@talented/core';
import { Small } from '@/ui/kit';
import { colors } from '@/ui/theme';

/** The website holds the legal pages, so they read the same everywhere and change without an app release. */
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL ?? 'https://talented.sg').replace(/\/$/, '');
export const legalUrl = (page: keyof typeof LEGAL_PATHS) => `${WEB_URL}${LEGAL_PATHS[page]}`;

export function LegalLink({ page, children }: { page: keyof typeof LEGAL_PATHS; children: string }) {
  return (
    <Text accessibilityRole="link" onPress={() => { void Linking.openURL(legalUrl(page)); }}
      style={{ color: colors.primary, textDecorationLine: 'underline' }}>{children}</Text>
  );
}

/** Footer for the account screens: the legal pages and who runs talented. */
export function LegalFooter() {
  return (
    <View style={{ gap: 6, paddingTop: 8 }}>
      <Small>
        <LegalLink page="terms">Terms</LegalLink>{' · '}<LegalLink page="privacy">Privacy</LegalLink>{' · '}
        <LegalLink page="guidelines">Community guidelines</LegalLink>{' · '}<LegalLink page="noFees">No fees, ever</LegalLink>
      </Small>
      <Small style={{ color: colors.muted }}>talented is a product of Maak.</Small>
    </View>
  );
}
