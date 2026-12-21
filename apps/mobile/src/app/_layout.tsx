import { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, BricolageGrotesque_600SemiBold, BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque';
import { InstrumentSans_400Regular, InstrumentSans_500Medium, InstrumentSans_600SemiBold } from '@expo-google-fonts/instrument-sans';
import { AuthProvider, useAuth } from '@/lib/auth';
import { colors } from '@/ui/theme';
import { withMonitoring } from '@/lib/monitoring';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, retry: 1 } },
});

export default withMonitoring(RootLayout);

function RootLayout() {
  const [fontsLoaded] = useFonts({
    BricolageGrotesque_600SemiBold, BricolageGrotesque_700Bold,
    InstrumentSans_400Regular, InstrumentSans_500Medium, InstrumentSans_600SemiBold,
  });
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <StatusBar style="dark" />
          {fontsLoaded ? <Routes /> : null}
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

function Routes() {
  const { ready, me, role } = useAuth();
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);
  if (!ready) return null;
  const signedIn = !!me;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }}>
      <Stack.Screen name="index" />
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="setup" />
        <Stack.Screen name="casting/[id]" />
        <Stack.Screen name="thread/[id]" />
        <Stack.Screen name="account" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && role === 'talent'}>
        <Stack.Screen name="(talent)" />
        <Stack.Screen name="apply/[roleId]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="calendar" />
        <Stack.Screen name="profile-edit" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && role === 'agency'}>
        <Stack.Screen name="(agency)" />
        <Stack.Screen name="submit/[roleId]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="talent/[id]" />
        <Stack.Screen name="package-new" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && role === 'company'}>
        <Stack.Screen name="(company)" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && (role === 'company' || role === 'agency')}>
        <Stack.Screen name="post" options={{ presentation: 'modal' }} />
        <Stack.Screen name="applicants/[id]" />
      </Stack.Protected>
    </Stack>
  );
}
