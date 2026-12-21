import { View } from 'react-native';
import { useAuth } from '@/lib/auth';
import { DataAndDeletion } from '@/ui/account';
import { LegalFooter } from '@/ui/legal';
import { Button, H3, Label, Screen, Small, TopBar } from '@/ui/kit';
import { colors } from '@/ui/theme';

/** Account and data for talent and agency users (companies have it as a tab). */
export default function AccountScreen() {
  const { me, role, switchRole } = useAuth();
  const others = (me?.user.roles ?? []).filter((r) => r !== role);
  return (
    <Screen>
      <TopBar title="Account and data" />
      <View style={{ gap: 20, paddingTop: 8 }}>
        <View style={{ backgroundColor: colors.surface, borderRadius: 16, padding: 16, gap: 4 }}>
          <Label>Signed in as</Label>
          <H3>{me?.user.name || me?.user.email}</H3>
          <Small>{me?.user.email}{me?.org ? ` · ${me.org.name}` : ''}</Small>
        </View>
        {others.map((r) => <Button key={r} kind="outline" title={`Switch to ${r} account`} onPress={() => switchRole(r)} />)}
        <DataAndDeletion />
        <LegalFooter />
      </View>
    </Screen>
  );
}
