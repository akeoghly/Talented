import { useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PhotoStrip } from '@/ui/photos';
import { MessageSquare, Video } from 'lucide-react-native';
import { STATUS_LABEL, type ApplicationStatus } from '@talented/core';
import { api } from '@/lib/api';
import type { Applicant, ApplicantsResponse } from '@/lib/types';
import { closesLabel } from '@/lib/format';
import { Button, Divider, Empty, ErrorView, Loading, Pill, Portrait, Row, Screen, Segmented, Small, TopBar } from '@/ui/kit';
import { colors, type } from '@/ui/theme';

type F = 'new' | 'short' | 'all';
const NEXT: Partial<Record<ApplicationStatus, Array<{ to: ApplicationStatus; label: string; kind: 'primary' | 'outline' | 'ink' }>>> = {
  sent: [{ to: 'shortlisted', label: 'Shortlist', kind: 'primary' }, { to: 'not_selected', label: 'Not this time', kind: 'outline' }],
  viewed: [{ to: 'shortlisted', label: 'Shortlist', kind: 'primary' }, { to: 'not_selected', label: 'Not this time', kind: 'outline' }],
  shortlisted: [{ to: 'callback', label: 'Callback', kind: 'primary' }, { to: 'booked', label: 'Book', kind: 'ink' }, { to: 'not_selected', label: 'Not this time', kind: 'outline' }],
  callback: [{ to: 'booked', label: 'Book', kind: 'ink' }, { to: 'not_selected', label: 'Not this time', kind: 'outline' }],
};

export default function Applicants() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['applicants', id], queryFn: () => api<ApplicantsResponse>(`/castings/${id}/applicants`) });
  const [f, setF] = useState<F>('new');
  const [roleId, setRoleId] = useState<string | null>(null);
  const move = useMutation({
    mutationFn: (v: { appId: string; status: ApplicationStatus }) => api(`/applications/${v.appId}/status`, { body: { status: v.status } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['applicants', id] }); qc.invalidateQueries({ queryKey: ['org-castings'] }); },
  });
  const d = q.data;
  const all = (d?.applicants ?? []).filter((a) => !roleId || a.roleId === roleId);
  const rows = all.filter((a) => (f === 'new' ? a.status === 'sent' || a.status === 'viewed' : f === 'short' ? ['shortlisted', 'callback', 'booked'].includes(a.status) : true));

  return (
    <Screen scroll={false}>
      <TopBar title={d?.casting.title} sub={d ? `${d.casting.status === 'open' ? closesLabel(d.casting.closesAt).text : 'Closed'}${d.casting.clientName ? ` · ${d.casting.clientName}` : ''}` : undefined}
        right={d ? <Button small kind="ghost" title="Details" onPress={() => router.push(`/casting/${id}`)} /> : undefined} />
      {q.isLoading ? <Loading /> : !d ? <ErrorView error={q.error} retry={q.refetch} /> : (
        <FlatList
          data={rows}
          keyExtractor={(a) => a.id}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.primary} />}
          ListHeaderComponent={
            <View style={{ paddingHorizontal: 20, gap: 12, paddingBottom: 8 }}>
              {d.roles.length > 1 ? (
                <Segmented<string> value={roleId ?? 'all'} onChange={(v) => setRoleId(v === 'all' ? null : v)}
                  options={[{ value: 'all', label: 'All roles' }, ...d.roles.map((r) => ({ value: r.id, label: r.name.split(',')[0]! }))]} />
              ) : null}
              <Segmented<F> value={f} onChange={setF} options={[
                { value: 'new', label: `New · ${all.filter((a) => a.status === 'sent' || a.status === 'viewed').length}` },
                { value: 'short', label: `Shortlist · ${all.filter((a) => ['shortlisted', 'callback', 'booked'].includes(a.status)).length}` },
                { value: 'all', label: `All · ${all.length}` },
              ]} />
              {move.error ? <Small style={{ color: colors.ink }}>⚠ {move.error.message}</Small> : null}
            </View>
          }
          ItemSeparatorComponent={() => <Divider style={{ marginHorizontal: 20 }} />}
          renderItem={({ item }) => (
            <ApplicantRow a={item} roleName={d.roles.length > 1 ? d.roles.find((r) => r.id === item.roleId)?.name : undefined}
              busy={move.isPending && move.variables?.appId === item.id} onMove={(status) => move.mutate({ appId: item.id, status })} />
          )}
          ListEmptyComponent={<View style={{ paddingHorizontal: 20 }}><Empty title="No one here yet" body={f === 'new' ? 'New applicants and agency submissions land here.' : 'Shortlist people from New.'} /></View>}
        />
      )}
    </Screen>
  );
}

function ApplicantRow({ a, roleName, busy, onMove }: { a: Applicant; roleName?: string; busy: boolean; onMove(s: ApplicationStatus): void }) {
  const t = a.talent;
  const via = a.source === 'agency_submission' ? `Submitted by ${a.agency?.name}` : a.agency ? `Applied direct · ${a.agency.name} represents` : 'Freelance · applied direct';
  return (
    <View style={{ paddingHorizontal: 20, paddingVertical: 14, gap: 10 }}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <Portrait tone={t.tone} uri={t.photos[0]?.thumbUrl} size={{ w: 64, h: 80 }} radius={10} />
        <View style={{ flex: 1, gap: 2 }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <Text style={[type.h3, { flex: 1 }]} numberOfLines={1}>{t.name}</Text>
            <Pill text={STATUS_LABEL[a.status]} tone={a.status === 'booked' ? 'ink' : a.status === 'callback' ? 'coral' : a.status === 'shortlisted' ? 'violet' : 'neutral'} />
          </Row>
          <Small>Playing {t.playingAgeMin}–{t.playingAgeMax}{t.heightCm ? ` · ${t.heightCm} cm` : ''} · {t.languages.join(', ')}</Small>
          {roleName ? <Small>{roleName}</Small> : null}
          <Small style={{ color: colors.primary800 }}>{via}</Small>
          {a.hasSelfTape || t.hasReel ? (
            <Row gap={4}><Video size={14} color={colors.muted} /><Small>{a.selfTape ? `Self-tape · ${a.selfTape.host ?? 'link'}` : 'Reel'}</Small></Row>
          ) : null}
        </View>
      </Row>
      {t.photos.length > 1 ? <PhotoStrip photos={t.photos} height={96} /> : null}
      {t.bio ? <Small numberOfLines={3}>{t.bio}</Small> : null}
      {a.answer ? <View style={{ backgroundColor: colors.surface, borderRadius: 12, padding: 12 }}><Small style={{ color: colors.ink }}>“{a.answer}”</Small></View> : null}
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {(NEXT[a.status] ?? []).map((n) => <Button key={n.to} small kind={n.kind} title={n.label} disabled={busy} onPress={() => onMove(n.to)} />)}
        {a.threadId ? <Button small kind="ghost" title="Message" icon={<MessageSquare size={16} color={colors.primary800} />} onPress={() => router.push(`/thread/${a.threadId}`)} /> : null}
      </Row>
    </View>
  );
}
