import { View } from 'react-native';
import { useAuth } from '@/lib/auth';
import { Verified } from '@/ui/cards';
import { DataAndDeletion, DeletionBanner } from '@/ui/account';
import { LegalFooter } from '@/ui/legal';
import { Body, Button, Divider, H1, H3, Label, Row, Screen, Small } from '@/ui/kit';
import { PendingBanner } from '@/ui/org';
import { colors } from '@/ui/theme';

export default function Account() {
  const { me, switchRole } = useAuth();
  const others = (me?.user.roles ?? []).filter((r) => r !== me?.org?.kind);
  return (
    <Screen>
      <View style={{ gap: 20, paddingTop: 12 }}>
        <H1>Account</H1>
        <DeletionBanner />
        <PendingBanner />
        <View style={{ backgroundColor: colors.surface, borderRadius: 16, padding: 16, gap: 6 }}>
          <Label>{me?.org?.kind === 'agency' ? 'Agency' : 'Company'}</Label>
          <Row gap={6}><H3>{me?.org?.name}</H3>{me?.org?.verification === 'verified' ? <Verified /> : null}</Row>
          <Small>{me?.user.name} · {me?.user.email}</Small>
        </View>
        <View style={{ gap: 6 }}>
          <Label>Plan</Label>
          <Body>Free while we’re in early access. Featured castings and team seats come later.</Body>
        </View>
        <Divider />
        {others.map((r) => <Button key={r} kind="outline" title={`Switch to ${r} account`} onPress={() => switchRole(r)} />)}
        <DataAndDeletion />
        <LegalFooter />
      </View>
    </Screen>
  );
}
