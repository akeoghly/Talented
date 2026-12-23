import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Ellipsis, MapPin, Send, ShieldAlert } from 'lucide-react-native';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { MessageView, ThreadDetail } from '@/lib/types';
import { messageTime, shortDate, time12 } from '@/lib/format';
import { Button, ErrorText, ErrorView, Field, H3, Loading, Row, Small, TopBar } from '@/ui/kit';
import { colors, fonts, type } from '@/ui/theme';
import { ActionMenu, ReportSheet, type ReportSubject } from '@/ui/safety';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function Thread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['thread', id], queryFn: () => api<ThreadDetail>(`/threads/${id}`), refetchInterval: 15_000 });
  const [text, setText] = useState('');
  const [inviting, setInviting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const list = useRef<FlatList<MessageView>>(null);
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState<ReportSubject | null>(null);
  const block = useMutation({
    mutationFn: (v: { userId: string; on: boolean }) => v.on ? api('/blocks', { body: { userId: v.userId } }) : api(`/blocks/${v.userId}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['thread', id] }); qc.invalidateQueries({ queryKey: ['threads'] }); },
  });

  useEffect(() => { qc.invalidateQueries({ queryKey: ['threads'] }); }, [qc, q.dataUpdatedAt]);

  const send = useMutation({
    mutationFn: (body: string) => api<{ held: boolean; heldReasons: string[] }>(`/threads/${id}/messages`, { body: { body } }),
    onSuccess: (res) => {
      setText('');
      setNotice(res.held ? 'Held for review: it mentions payment to get work. If this is a mistake, our team will release it.' : null);
      qc.invalidateQueries({ queryKey: ['thread', id] });
    },
  });
  const respond = useMutation({
    mutationFn: (v: { messageId: string; response: 'confirmed' | 'declined' }) => api(`/messages/${v.messageId}/respond`, { body: { response: v.response } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['thread', id] }),
  });

  const t = q.data;
  const isOrg = !!me?.org;
  const others = t?.people.filter((p) => p.id !== me?.user.id) ?? [];
  const nameOf = (uid: string) => {
    const p = t?.people.find((x) => x.id === uid);
    return p ? (p.org ?? p.name) : '';
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.paper }} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <TopBar title={others.map((o) => o.org ?? o.name).join(', ') || 'Conversation'} sub={t?.subject}
          right={others.length ? (
            <Pressable onPress={() => setMenu(true)} accessibilityRole="button" accessibilityLabel="Report or block" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Ellipsis size={24} color={colors.ink} />
            </Pressable>
          ) : undefined} />
        <ActionMenu open={menu} onClose={() => setMenu(false)} actions={others.flatMap((o) => {
          const name = o.org ?? o.name;
          const isBlocked = !!t?.blockedByMe.includes(o.id);
          return [
            { label: `Report ${name}`, onPress: () => setReporting({ type: 'user', id: o.id, label: name }), destructive: true },
            { label: isBlocked ? `Unblock ${name}` : `Block ${name}`, onPress: () => block.mutate({ userId: o.id, on: !isBlocked }) },
          ];
        })} />
        <ReportSheet subject={reporting} onClose={() => setReporting(null)} />
        {q.isLoading ? <Loading /> : !t ? <ErrorView error={q.error} retry={q.refetch} /> : (
          <FlatList
            ref={list}
            data={t.messages}
            keyExtractor={(m) => m.id}
            contentContainerStyle={{ padding: 16, gap: 10 }}
            onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
            renderItem={({ item: m }) => {
              const mine = m.senderId === me?.user.id;
              if (m.kind === 'status') return <Text style={st.status}>{m.body} · {messageTime(m.createdAt)}</Text>;
              if (m.kind === 'callback_invite' && m.invite) {
                return <Invite m={m} mine={mine} from={nameOf(m.senderId)} canRespond={!mine && !isOrg}
                  busy={respond.isPending} onRespond={(response) => respond.mutate({ messageId: m.id, response })} />;
              }
              if (m.held && !mine) {
                return (
                  <View style={st.held}>
                    <ShieldAlert size={18} color={colors.ink} />
                    <Small style={{ flex: 1, color: colors.ink }}>A message from {nameOf(m.senderId)} is held for review because it mentions fees or payment. Never pay to be cast.</Small>
                  </View>
                );
              }
              return (
                <Pressable onLongPress={mine ? undefined : () => setReporting({ type: 'message', id: m.id, label: 'this message' })}
                  accessibilityHint={mine ? undefined : 'Long press to report'}
                  accessibilityActions={mine ? undefined : [{ name: 'report', label: 'Report this message' }]} onAccessibilityAction={() => setReporting({ type: 'message', id: m.id, label: 'this message' })} style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: 2 }}>
                  {!mine && others.length > 1 ? <Small>{nameOf(m.senderId)}</Small> : null}
                  <View style={[st.bubble, mine ? st.mine : st.theirs, m.held && { opacity: 0.6 }]}>
                    <Text style={[type.body, mine && { color: '#FFF' }]}>{m.body}</Text>
                  </View>
                  <Small>{m.held ? 'Held for review' : messageTime(m.createdAt)}</Small>
                </Pressable>
              );
            }}
          />
        )}
        {t?.suspended.names.length ? (
          <View style={[st.held, { margin: 12 }]} accessibilityRole="alert">
            <ShieldAlert size={18} color={colors.ink} />
            <Small style={{ flex: 1, color: colors.ink }}>
              We’ve suspended {t.suspended.names.join(' and ')}. Please don’t meet them, pay them or send them documents. If you already have, email support@talented.sg. If money was taken, report it to the police too.
            </Small>
          </View>
        ) : null}
        {respond.error ?? block.error ? <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}><ErrorText>{(respond.error ?? block.error)!.message}</ErrorText></View> : null}
        {inviting && t ? <InviteForm threadId={t.id} onDone={() => { setInviting(false); qc.invalidateQueries({ queryKey: ['thread', id] }); }} onCancel={() => setInviting(false)} /> : (
          t?.suspended.nobodyLeft ? null : t && t.blocked.length ? (
            <View style={[st.composer, { gap: 8 }]}>
              <Small style={{ color: colors.ink }}>{t.blockedByMe.length ? 'You blocked someone in this conversation, so messages are off.' : 'You can’t send messages in this conversation.'}</Small>
              {t.blockedByMe.map((b) => (
                <Button key={b} small kind="outline" title={`Unblock ${nameOf(b)}`} busy={block.isPending} onPress={() => block.mutate({ userId: b, on: false })} />
              ))}
            </View>
          ) : <View style={st.composer}>
            {notice ? <Small style={{ color: colors.ink }}>{notice}</Small> : null}
            <ErrorText>{send.error?.message}</ErrorText>
            {isOrg && t?.kind === 'casting' ? (
              <Pressable onPress={() => setInviting(true)} style={st.inviteBtn} accessibilityRole="button">
                <CalendarClock size={18} color={colors.primary800} />
                <Text style={{ fontFamily: fonts.bodySemi, color: colors.primary800 }}>Invite to callback</Text>
              </Pressable>
            ) : null}
            <Row gap={8}>
              <TextInput value={text} onChangeText={setText} placeholder="Message" placeholderTextColor={colors.muted} multiline
                style={st.input} accessibilityLabel="Message" />
              <Pressable onPress={() => text.trim() && send.mutate(text.trim())} disabled={!text.trim() || send.isPending}
                style={[st.send, { opacity: text.trim() ? 1 : 0.4 }]} accessibilityRole="button" accessibilityLabel="Send">
                <Send size={20} color="#FFF" />
              </Pressable>
            </Row>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Invite({ m, mine, from, canRespond, busy, onRespond }: {
  m: MessageView; mine: boolean; from: string; canRespond: boolean; busy: boolean; onRespond(r: 'confirmed' | 'declined'): void;
}) {
  const inv = m.invite!;
  const confirmed = inv.state === 'confirmed';
  return (
    <View style={[st.invite, { alignSelf: mine ? 'flex-end' : 'flex-start' }]}>
      <Small>{mine ? 'You sent a callback invite' : `${from} invited you to a callback`}</Small>
      <H3>{shortDate(inv.date)}, {time12(inv.time)}</H3>
      <Small>{inv.durationMinutes} minutes</Small>
      <Row gap={6}>
        <MapPin size={16} color={colors.muted} />
        <Small style={{ flex: 1 }}>{confirmed || mine ? inv.address : `${inv.area} · exact address after you confirm`}</Small>
      </Row>
      {inv.state === 'pending' && canRespond ? (
        <Row gap={8}>
          <Button small title="Confirm" busy={busy} onPress={() => onRespond('confirmed')} style={{ flex: 1 }} />
          <Button small kind="outline" title="Another time" disabled={busy} onPress={() => onRespond('declined')} style={{ flex: 1 }} />
        </Row>
      ) : (
        <Text style={[type.small, { fontFamily: fonts.bodySemi, color: confirmed ? colors.primary800 : colors.ink }]}>
          {inv.state === 'pending' ? 'Waiting for a reply' : confirmed ? 'Confirmed' : 'Another time asked'}
        </Text>
      )}
    </View>
  );
}

function InviteForm({ threadId, onDone, onCancel }: { threadId: string; onDone(): void; onCancel(): void }) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('10:00');
  const [area, setArea] = useState('');
  const [address, setAddress] = useState('');
  const m = useMutation({
    mutationFn: () => api(`/threads/${threadId}/invite`, { body: { date, time, durationMinutes: 30, area, address } }),
    onSuccess: onDone,
  });
  return (
    <View style={[st.composer, { gap: 10 }]}>
      <H3>Callback invite</H3>
      <Row gap={8}>
        <Field label="Date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" style={{ flex: 1 }} />
        <Field label="Time" value={time} onChangeText={setTime} placeholder="HH:MM" style={{ width: 100 }} />
      </Row>
      <Field label="Area" value={area} onChangeText={setArea} placeholder="e.g. Tanjong Pagar" />
      <Field label="Exact address" value={address} onChangeText={setAddress} hint="Only shown once the talent confirms." />
      <ErrorText>{m.error?.message}</ErrorText>
      <Row gap={8}>
        <Button small title="Send invite" busy={m.isPending} onPress={() => m.mutate()} style={{ flex: 1 }}
          disabled={!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time) || area.length < 2 || address.length < 5} />
        <Button small kind="outline" title="Cancel" onPress={onCancel} />
      </Row>
    </View>
  );
}

const st = StyleSheet.create({
  status: { alignSelf: 'center', fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.muted, paddingVertical: 4 },
  bubble: { maxWidth: '82%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  mine: { backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  theirs: { backgroundColor: colors.surface, borderBottomLeftRadius: 6 },
  held: { flexDirection: 'row', gap: 10, backgroundColor: colors.coral, borderRadius: 14, padding: 12, alignItems: 'flex-start' },
  invite: { width: '86%', backgroundColor: colors.surface, borderRadius: 16, padding: 14, gap: 6, borderLeftWidth: 4, borderLeftColor: colors.primary },
  composer: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10, gap: 8, backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  inviteBtn: { flexDirection: 'row', gap: 6, alignItems: 'center', alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 12, borderRadius: 999, backgroundColor: colors.primary50 },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: 22, backgroundColor: colors.paper, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontFamily: fonts.body, fontSize: 16, color: colors.ink },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
