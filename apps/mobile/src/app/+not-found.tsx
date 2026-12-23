import { View } from 'react-native';
import { router } from 'expo-router';
import { Body, Button, H1, Screen } from '@/ui/kit';
import { colors } from '@/ui/theme';

/** An old or mistyped link into the app. */
export default function NotFound() {
  return (
    <Screen footer={<Button title="Go to talented" onPress={() => router.replace('/')} />}>
      <View style={{ gap: 10, paddingTop: 80 }}>
        <H1>That page isn’t here</H1>
        <Body style={{ color: colors.muted }}>The link may be old, or it may be for a different kind of account.</Body>
      </View>
    </Screen>
  );
}
