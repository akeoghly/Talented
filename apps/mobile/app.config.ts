import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json holds the app's settings; this file only adds what depends on the build
 * (ROADMAP B4). Profiles live in eas.json; setup steps in docs/RUNBOOK.md.
 */
const RELEASE_PROFILES = ['preview', 'production'];

export default ({ config }: ConfigContext): ExpoConfig => {
  const profile = process.env.EAS_BUILD_PROFILE;
  if (profile && RELEASE_PROFILES.includes(profile)) {
    const api = process.env.EXPO_PUBLIC_API_URL ?? '';
    if (!api.startsWith('https://')) throw new Error(`The ${profile} build must talk to an https API (EXPO_PUBLIC_API_URL is "${api}").`);
    if (!(config.extra?.eas as { projectId?: string } | undefined)?.projectId) {
      throw new Error('Set expo.extra.eas.projectId in app.json first (eas init; RUNBOOK step 8). Push notifications need it.');
    }
  }
  return {
    ...config,
    name: config.name ?? 'Talented',
    slug: config.slug ?? 'talented',
    // No over-the-air updates. Expo code-signs them only on its paid plans, and the
    // app must never run remote code that isn't signed (SECURITY.md §4.10). Fixes
    // ship as store builds; revisit if a paid plan or a self-hosted update server
    // with code signing becomes worthwhile.
    updates: { enabled: false },
    plugins: [
      ...(config.plugins ?? []),
      // Native crash reporting. Source maps go to Sentry only when SENTRY_AUTH_TOKEN is set
      // as an EAS secret (RUNBOOK step 10); otherwise the build skips the upload.
      ['@sentry/react-native/expo', { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT, url: 'https://de.sentry.io/', disableAutoUpload: !process.env.SENTRY_AUTH_TOKEN }],
    ],
    android: {
      ...config.android,
      // Set by the Release APK workflow (GitHub builds); EAS keeps its own count.
      ...(process.env.ANDROID_VERSION_CODE ? { versionCode: Number(process.env.ANDROID_VERSION_CODE) } : {}),
      // Firebase's config for push on Android (FCM), from an Expo file environment variable.
      ...(process.env.GOOGLE_SERVICES_JSON ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON } : {}),
    },
  };
};
