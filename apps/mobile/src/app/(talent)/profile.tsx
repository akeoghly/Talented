import { useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { CalendarDays, ChevronRight, UserCog } from 'lucide-react-native';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { DeletionBanner } from '@/ui/account';
import { Body, Button, Divider, H1, H3, Label, Portrait, Row, Screen, Small } from '@/ui/kit';
import { PhotoStrip } from '@/ui/photos';
import { Verified } from '@/ui/cards';
import { colors, type } from '@/ui/theme';

const RULE: Record<string, string> = {
  cc_me: 'You can apply to open castings yourself. Your agency is copied and credited.',
  through_me: 'Your agency submits you. Direct applications are switched off.',
  freelance_outside_divisions: 'Your agency handles its divisions. Outside them you apply freely.',
};

export default function Profile() {
  const { me, switchRole, refresh } = useAuth();
  const [saving, setSaving] = useState(false);
  const setOpen = async (open: boolean) => {
    setSaving(true);
    try { await api('/me/talent/settings', { method: 'PATCH', body: { openToRepresentation: open } }); await refresh(); } finally { setSaving(false); }
  };
  const p = me?.profile;
  const others = (me?.user.roles ?? []).filter((r) => r !== 'talent');
  return (
    <Screen>
      <View style={{ paddingTop: 12, gap: 20 }}>
        <H1>Profile</H1>
        <DeletionBanner />
        <Row gap={16}>
          <Portrait tone={p?.tone ?? 0} uri={me?.photos[0]?.thumbUrl} size={{ w: 96, h: 120 }} radius={14} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={type.h2}>{p?.displayName ?? me?.user.name}</Text>
            <Small>Playing age {p?.playingAgeMin}–{p?.playingAgeMax}{p?.heightCm ? ` · ${p.heightCm} cm` : ''}</Small>
            <Small>{p?.languages.join(', ')}</Small>
            <Small>{p?.region}</Small>
            <Button small kind="outline" title="Edit profile" onPress={() => router.push('/profile-edit')} style={{ alignSelf: 'flex-start', marginTop: 6 }} />
          </View>
        </Row>
        {(me?.photos.length ?? 0) > 1 ? <PhotoStrip photos={me!.photos} height={96} /> : null}
        {p?.bio ? <Body style={{ color: colors.muted }}>{p.bio}</Body> : null}
        <View style={{ backgroundColor: colors.surface, borderRadius: 16, padding: 16, gap: 6 }}>
          <Label>Representation</Label>
          {me?.representation ? (
            <>
              <Row gap={6}><H3>{me.representation.agencyName}</H3><Verified /></Row>
              <Body style={{ color: colors.muted }}>{RULE[me.representation.directRule]}</Body>
            </>
          ) : (
            <>
              <Row gap={12} style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <H3>Open to representation</H3>
                  <Small>{p?.openToRepresentation ? 'Verified agencies can find you in Scout and message you.' : 'Off: agencies can’t find you in Scout.'}</Small>
                </View>
                <Switch value={!!p?.openToRepresentation} disabled={saving} onValueChange={setOpen}
                  trackColor={{ true: colors.primary, false: colors.line }} accessibilityLabel="Open to representation" />
              </Row>
            </>
          )}
        </View>
        <View>
          <Item icon={<CalendarDays size={22} color={colors.ink} strokeWidth={1.75} />} label="My calendar" sub="Keep it current so your agency can submit you" onPress={() => router.push('/calendar')} />
          <Divider />
          <Item label="Photos" sub={(me?.photos.length ?? 0) === 0 ? 'Add photos so agencies and casting teams can see you' : `${me!.photos.length} photo${me!.photos.length === 1 ? '' : 's'} · first one is your headshot`} onPress={() => router.push('/profile-edit')} />
          <Divider />
          {others.map((r) => (
            <View key={r}><Item label={`Switch to ${r === 'agency' ? 'agency' : 'company'} account`} onPress={() => switchRole(r)} /><Divider /></View>
          ))}
          <Item icon={<UserCog size={22} color={colors.ink} strokeWidth={1.75} />} label="Account and data" sub="Download your data, delete your account, sign out" onPress={() => router.push('/account')} />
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
