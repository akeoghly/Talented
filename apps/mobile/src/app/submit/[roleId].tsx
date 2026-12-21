import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react-native';
import { api } from '@/lib/api';
import type { CastingView, RosterForRole } from '@/lib/types';
import { shortDate } from '@/lib/format';
import { Body, Button, CheckRow, Divider, ErrorView, Field, H1, H2, Loading, Pill, Portrait, Screen, Small, TopBar } from '@/ui/kit';
import { colors } from '@/ui/theme';

export default function Submit() {
  const { roleId, castingId } = useLocalSearchParams<{ roleId: string; castingId: string }>();
  const qc = useQueryClient();
  const casting = useQuery({ queryKey: ['casting', castingId], queryFn: () => api<CastingView>(`/castings/${castingId}`), enabled: !!castingId });
  const q = useQuery({ queryKey: ['role-roster', roleId], queryFn: () => api<RosterForRole[]>(`/roles/${roleId}/roster`) });
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (q.data) setPicked(q.data.filter((t) => t.fitsAge && !t.clashes.length && !t.application).slice(0, 3).map((t) => t.talentId));
  }, [q.data]);
  const send = useMutation({
    mutationFn: () => api<{ submitted: number; alreadyIn: string[] }>('/submissions', { body: { roleId, talentIds: picked, note: note.trim() || undefined } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['role-roster', roleId] }); qc.invalidateQueries({ queryKey: ['agency-today'] }); },
  });
  const role = casting.data?.roles.find((r) => r.id === roleId);

  if (send.data) {
    return (
      <Screen footer={<Button title="Done" onPress={() => router.back()} />}>
        <TopBar onClose />
        <View style={{ gap: 14, paddingTop: 24 }}>
          <CircleCheck size={44} color={colors.primary} strokeWidth={1.75} />
          <H1>Submitted {send.data.submitted}</H1>
          <Body style={{ color: colors.muted }}>Each of them has been told, and you’ll follow every stage from Today.</Body>
        </View>
      </Screen>
    );
  }

  return (
    <Screen footer={<>
      {send.error ? <Small style={{ color: colors.ink }}>⚠ {send.error.message}</Small> : null}
      <Button title={picked.length ? `Submit ${picked.length}` : 'Pick talent to submit'} disabled={!picked.length} busy={send.isPending} onPress={() => send.mutate()} />
    </>}>
      <TopBar onClose sub={casting.data?.title} title={role?.name ?? 'Submit'} />
      <View style={{ gap: 16 }}>
        {role ? <Small>Age {role.ageMin}–{role.ageMax} · {role.fee} · shoot {role.shootDates.map(shortDate).join(', ')}</Small> : null}
        <H2>Your roster</H2>
        <Small>Sorted by fit. Clashes come from each person’s calendar.</Small>
        {q.isLoading ? <Loading /> : q.error ? <ErrorView error={q.error} retry={q.refetch} /> : (q.data ?? []).map((t, i) => {
          const already = !!t.application;
          return (
            <View key={t.talentId}>
              {i ? <Divider /> : null}
              <CheckRow
                checked={picked.includes(t.talentId)}
                onToggle={() => !already && setPicked(picked.includes(t.talentId) ? picked.filter((x) => x !== t.talentId) : [...picked, t.talentId])}
                label={t.name}
                sub={`Playing ${t.playingAgeMin}–${t.playingAgeMax}${t.heightCm ? ` · ${t.heightCm} cm` : ''}${t.fitsAge ? '' : ' · outside age range'}`}
                right={
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Portrait tone={t.tone} uri={t.photo} size={36} />
                    {already ? <Pill text="Already in" /> : t.clashes.length ? <Pill text="Booked" tone="ink" /> : t.holds.length ? <Pill text="On hold" tone="coral" /> : null}
                  </View>
                }
              />
            </View>
          );
        })}
        <Field label="Note to the casting team (optional)" value={note} onChangeText={setNote} multiline maxLength={500} />
      </View>
    </Screen>
  );
}
