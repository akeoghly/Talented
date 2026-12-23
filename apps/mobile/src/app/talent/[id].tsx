import { useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PhotoStrip } from '@/ui/photos';
import { api } from '@/lib/api';
import type { RosterMember } from '@/lib/types';
import { dayOfMonth, shortDate, weekdayLetter } from '@/lib/format';
import { Button, Divider, ErrorText, ErrorView, Field, H1, H2, Label, Loading, Pill, Portrait, RadioCard, RadioGroup, Row, Screen, Small, TIGHT, TopBar } from '@/ui/kit';
import { colors, fonts, type } from '@/ui/theme';

const RULES = [
  ['cc_me', 'They can apply; copy me in', 'Direct applications are linked to you and you’re credited.'],
  ['through_me', 'Everything goes through me', 'Direct applications are switched off. You submit them.'],
  ['freelance_outside_divisions', 'Free outside my divisions', 'You handle your divisions; outside them they apply freely.'],
] as const;
const CELL: Record<string, string> = { booked: colors.ink, hold: colors.coral, free: colors.primary100 };

export default function RosterTalent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['roster-member', id], queryFn: () => api<RosterMember>(`/agency/roster/${id}`) });
  // null until edited, so a refresh in the background can't replace what's being typed.
  const [draft, setNotes] = useState<string | null>(null);
  const notes = draft ?? q.data?.representation.notes ?? '';
  const save = useMutation({
    mutationFn: (body: { notes?: string; directRule?: string }) => api(`/agency/roster/${id}`, { method: 'PATCH', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['roster-member', id] }),
  });
  const m = q.data;
  if (q.isLoading) return <Screen><TopBar /><Loading /></Screen>;
  if (!m) return <Screen><TopBar /><ErrorView error={q.error} retry={q.refetch} /></Screen>;
  const p = m.profile;
  return (
    <Screen>
      <TopBar />
      <View style={{ gap: 20 }}>
        <Row gap={16}>
          <Portrait tone={p.tone} uri={m.photos[0]?.thumbUrl} size={{ w: 88, h: 110 }} radius={14} />
          <View style={{ flex: 1, gap: 4 }}>
            <H1>{p.displayName}</H1>
            <Small>Playing {p.playingAgeMin}–{p.playingAgeMax}{p.heightCm ? ` · ${p.heightCm} cm` : ''}</Small>
            <Small>{p.languages.join(', ')}</Small>
          </View>
        </Row>
        {m.photos.length > 1 ? <PhotoStrip photos={m.photos} /> : m.photos.length === 0 ? <Small>No photos yet.</Small> : null}
        {p.bio ? <Small style={{ color: colors.ink }}>{p.bio}</Small> : null}
        <View style={{ gap: 8 }}>
          <Label>Next 14 days</Label>
          <Row gap={4}>
            {m.calendar.slice(0, 14).map((d) => (
              <View key={d.date} accessible aria-label={`${shortDate(d.date)}: ${d.state === 'hold' ? 'on hold' : d.state ?? 'not set'}`} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                <Text {...TIGHT} style={{ fontFamily: fonts.body, fontSize: 10, color: colors.muted }}>{weekdayLetter(d.date)}</Text>
                <View style={{ width: '100%', aspectRatio: 0.7, borderRadius: 5, backgroundColor: d.state ? CELL[d.state] : colors.surface, alignItems: 'center', justifyContent: 'center' }}>
                  <Text {...TIGHT} style={{ fontFamily: fonts.bodySemi, fontSize: 11, color: d.state === 'booked' ? '#FFF' : colors.ink }}>{dayOfMonth(d.date)}</Text>
                  {d.state ? <Text {...TIGHT} style={{ fontFamily: fonts.body, fontSize: 10, color: d.state === 'booked' ? '#FFF' : colors.ink }}>{d.state[0]!.toUpperCase()}</Text> : null}
                </View>
              </View>
            ))}
          </Row>
          <Small>F free, H on hold, B booked. Blank days aren’t filled in.</Small>
        </View>
        <Divider />
        <View style={{ gap: 10 }}>
          <H2>In progress</H2>
          {m.inProgress.length === 0 ? <Small>Nothing in progress.</Small> : m.inProgress.map((a) => (
            <Row key={a.id} style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={type.bodyMedium} numberOfLines={1}>{a.castingTitle}</Text>
                <Small>{a.roleName} · {a.source === 'direct' ? 'applied direct' : 'you submitted'}</Small>
              </View>
              <Pill text={a.statusLabel} tone={a.status === 'callback' ? 'coral' : a.status === 'booked' ? 'ink' : 'neutral'} />
            </Row>
          ))}
        </View>
        <Divider />
        <RadioGroup label="Direct applications" style={{ gap: 10 }}>
          <H2>Direct applications</H2>
          {RULES.map(([v, t, s]) => (
            <RadioCard key={v} title={t} sub={s} selected={m.representation.directRule === v} onPress={() => save.mutate({ directRule: v })} />
          ))}
        </RadioGroup>
        <Field label="Private notes" value={notes} onChangeText={setNotes} multiline placeholder="Only your agency sees these" />
        <ErrorText>{save.error?.message}</ErrorText>
        <Button kind="outline" title="Save notes" busy={save.isPending} disabled={notes === (m.representation.notes ?? '')} onPress={() => save.mutate({ notes })} />
      </View>
    </Screen>
  );
}
