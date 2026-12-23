import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react-native';
import { api } from '@/lib/api';
import type { CastingView, RosterForRole } from '@/lib/types';
import { shortDate } from '@/lib/format';
import { Body, Button, CheckRow, Divider, Empty, ErrorText, ErrorView, Field, H1, H2, Loading, Pill, Portrait, Screen, Small, TopBar } from '@/ui/kit';
import { colors } from '@/ui/theme';

export default function Submit() {
  const { roleId, castingId } = useLocalSearchParams<{ roleId: string; castingId: string }>();
  const qc = useQueryClient();
  const casting = useQuery({ queryKey: ['casting', castingId], queryFn: () => api<CastingView>(`/castings/${castingId}`), enabled: !!castingId });
  const q = useQuery({ queryKey: ['role-roster', roleId], queryFn: () => api<RosterForRole[]>(`/roles/${roleId}/roster`) });
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const suggested = useRef(false);
  useEffect(() => {
    // Suggest once: a later refresh mustn't undo the agent's own picks.
    if (!q.data || suggested.current) return;
    suggested.current = true;
    setPicked(q.data.filter((t) => t.fitsAge && !t.clashes.length && !t.application).slice(0, 3).map((t) => t.talentId));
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
      <ErrorText>{send.error?.message}</ErrorText>
      <Button title={picked.length ? `Submit ${picked.length}` : 'Pick talent to submit'} disabled={!picked.length} busy={send.isPending} onPress={() => send.mutate()} />
    </>}>
      <TopBar onClose sub={casting.data?.title} title={role?.name ?? 'Submit'} />
      <View style={{ gap: 16 }}>
        {role ? <Small>Age {role.ageMin}–{role.ageMax} · {role.fee} · shoot {role.shootDates.map(shortDate).join(', ')}</Small> : null}
        <H2>Your roster</H2>
        <Small>Sorted by fit. Clashes come from each person’s calendar.</Small>
        {q.isLoading ? <Loading /> : q.error && !q.data ? <ErrorView error={q.error} retry={q.refetch} /> : (q.data ?? []).map((t, i) => {
          const already = !!t.application;
          return (
            <View key={t.talentId}>
              {i ? <Divider /> : null}
              <CheckRow
                checked={picked.includes(t.talentId)} disabled={already}
                onToggle={() => setPicked(picked.includes(t.talentId) ? picked.filter((x) => x !== t.talentId) : [...picked, t.talentId])}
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
        {q.data?.length === 0 ? <Empty title="No one on your roster yet" body="Talent you represent will be listed here." /> : null}
        <Field label="Note to the casting team (optional)" value={note} onChangeText={setNote} multiline maxLength={500} />
      </View>
    </Screen>
  );
}
