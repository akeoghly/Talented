import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { BadgeCheck, ShieldAlert } from 'lucide-react-native';
import type { CastingView, ThreadSummary } from '@/lib/types';
import { closesLabel, messageTime, shortDate } from '@/lib/format';
import { Fact, Pill, Portrait, Row, Small, TIGHT } from './kit';
import { colors, fonts, type } from './theme';

export function Verified({ size = 14 }: { size?: number }) {
  return <View role="img" aria-label="Verified"><BadgeCheck size={size} color={colors.primary} strokeWidth={2} /></View>;
}

/** The feed card: who's casting, the money, the dates, the terms — in that order. */
export function CastingCard({ casting, onPress }: { casting: CastingView; onPress?: () => void }) {
  const role = casting.roles[0];
  const closes = closesLabel(casting.closesAt);
  const fit = casting.roles.flatMap((r) => r.fit ?? [])[0];
  const applied = casting.roles.find((r) => r.myApplication);
  return (
    <Pressable onPress={onPress ?? (() => router.push(`/casting/${casting.id}`))} accessibilityRole="button"
      style={({ pressed }) => [st.card, pressed && { opacity: 0.9 }]}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={6} style={{ flex: 1 }}>
          <Small numberOfLines={1}>{casting.posterName}{casting.client ? ` for ${casting.client}` : ''}</Small>
          {casting.posterVerified ? <Verified /> : null}
        </Row>
        {closes.urgent ? <Pill text={closes.text} tone="coral" /> : <Small>{closes.text}</Small>}
      </Row>
      <Text style={[type.h2, { marginTop: 6 }]} numberOfLines={2}>{casting.title}</Text>
      {role ? (
        <>
          <Row gap={8} style={{ marginTop: 10, alignItems: 'baseline' }}>
            <Text style={type.fee}>{role.fee}</Text>
            <Small>{role.feeNote}</Small>
          </Row>
          <Row gap={12} style={{ marginTop: 12, alignItems: 'flex-start' }}>
            <Fact label="Shoot" value={role.shootDates.length ? shortDate(role.shootDates[0]!) + (role.shootDates.length > 1 ? ` +${role.shootDates.length - 1}` : '') : 'TBC'} />
            <Fact label="Usage" value={casting.usageShort} />
            <Fact label={casting.roles.length > 1 ? 'Roles' : 'Age'} value={casting.roles.length > 1 ? String(casting.roles.length) : `${role.ageMin}–${role.ageMax}`} />
          </Row>
        </>
      ) : null}
      {applied?.myApplication ? (
        <Text style={[st.note, { color: colors.primary800 }]}>Applied · {applied.name}</Text>
      ) : fit ? (
        <Text style={st.note}>{fit}</Text>
      ) : null}
    </Pressable>
  );
}

export function ThreadRow({ thread, onPress }: { thread: ThreadSummary; onPress(): void }) {
  const who = thread.with.map((w) => w.name).join(', ') || 'Talented';
  const verified = thread.with.some((w) => w.verified);
  const preview = thread.heldOnly
    ? 'Message held for review'
    : thread.last?.kind === 'callback_invite' ? 'Callback invite' : thread.last?.body ?? '';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.thread, pressed && { backgroundColor: colors.segment }]}>
      <Portrait tone={who.length} size={44} />
      <View style={{ flex: 1, gap: 2 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={4} style={{ flex: 1 }}>
            <Text style={[type.bodyMedium, thread.unread ? { fontFamily: fonts.bodySemi } : null]} numberOfLines={1}>{who}</Text>
            {verified ? <Verified size={13} /> : null}
          </Row>
          {thread.last ? <Small>{messageTime(thread.last.createdAt)}</Small> : null}
        </Row>
        <Small numberOfLines={1}>{thread.castingTitle ?? thread.subject}</Small>
        <Row gap={6}>
          {thread.heldOnly ? <ShieldAlert size={14} color={colors.ink} /> : null}
          <Text style={[type.small, { color: thread.unread ? colors.ink : colors.muted, flex: 1 }]} numberOfLines={1}>{preview}</Text>
          {thread.unread ? <View style={st.dot} aria-label={`${thread.unread} unread`}><Text {...TIGHT} style={st.dotText}>{thread.unread}</Text></View> : null}
        </Row>
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 16, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  note: { marginTop: 12, fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.primary800 },
  thread: { flexDirection: 'row', gap: 12, paddingVertical: 12, paddingHorizontal: 20, alignItems: 'flex-start' },
  dot: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  dotText: { color: '#FFF', fontFamily: fonts.bodySemi, fontSize: 11 },
});
