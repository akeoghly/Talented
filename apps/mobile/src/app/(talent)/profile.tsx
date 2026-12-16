import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { CalendarDays, ChevronRight, LogOut } from 'lucide-react-native';
import { useAuth } from '@/lib/auth';
import { Body, Divider, H1, H3, Label, Portrait, Row, Screen, Small } from '@/ui/kit';
import { Verified } from '@/ui/cards';
import { colors, type } from '@/ui/theme';

const RULE: Record<string, string> = {
  cc_me: 'You can apply to open castings yourself. Your agency is copied and credited.',
  through_me: 'Your agency submits you. Direct applications are switched off.',
  freelance_outside_divisions: 'Your agency handles its divisions. Outside them you apply freely.',
};

export default function Profile() {
  const { me, signOut, switchRole } = useAuth();
  const p = me?.profile;
  const others = (me?.user.roles ?? []).filter((r) => r !== 'talent');
  return (
    <Screen>
      <View style={{ paddingTop: 12, gap: 20 }}>
        <H1>Profile</H1>
        <Row gap={16}>
          <Portrait tone={p?.tone ?? 0} size={{ w: 96, h: 120 }} radius={14} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={type.h2}>{p?.displayName ?? me?.user.name}</Text>
            <Small>Playing age {p?.playingAgeMin}–{p?.playingAgeMax}{p?.heightCm ? ` · ${p.heightCm} cm` : ''}</Small>
            <Small>{p?.languages.join(', ')}</Small>
            <Small>{p?.region}</Small>
          </View>
        </Row>
        <View style={{ backgroundColor: colors.surface, borderRadius: 16, padding: 16, gap: 6 }}>
          <Label>Representation</Label>
          {me?.representation ? (
            <>
              <Row gap={6}><H3>{me.representation.agencyName}</H3><Verified /></Row>
              <Body style={{ color: colors.muted }}>{RULE[me.representation.directRule]}</Body>
            </>
          ) : <Body style={{ color: colors.muted }}>Freelance. Verified agencies can find you in Scout.</Body>}
        </View>
        <View>
          <Item icon={<CalendarDays size={22} color={colors.ink} strokeWidth={1.75} />} label="My calendar" sub="Keep it current so your agency can submit you" onPress={() => router.push('/calendar')} />
          <Divider />
          <Item label="Photos and reel" sub={`${p?.photoCount ?? 0} photos${p?.hasReel ? ' · reel added' : ''} · upload coming soon`} />
          <Divider />
          {others.map((r) => (
            <View key={r}><Item label={`Switch to ${r === 'agency' ? 'agency' : 'company'} account`} onPress={() => switchRole(r)} /><Divider /></View>
          ))}
          <Item icon={<LogOut size={22} color={colors.ink} strokeWidth={1.75} />} label="Sign out" onPress={signOut} />
        </View>
      </View>
    </Screen>
  );
}

function Item({ icon, label, sub, onPress }: { icon?: React.ReactNode; label: string; sub?: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 10 }}>
      {icon}
      <View style={{ flex: 1 }}>
        <Body>{label}</Body>
        {sub ? <Small>{sub}</Small> : null}
      </View>
      {onPress ? <ChevronRight size={20} color={colors.muted} /> : null}
    </Pressable>
  );
}
