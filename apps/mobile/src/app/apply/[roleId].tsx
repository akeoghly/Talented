import { useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react-native';
import { selfTapeHost } from '@talented/core';
import { api } from '@/lib/api';
import type { CastingView, RoleView } from '@/lib/types';
import { shortDate } from '@/lib/format';
import { Body, Button, CheckRow, ErrorText, ErrorView, Field, H1, H2, Label, Loading, Row, Screen, Small, TopBar } from '@/ui/kit';
import { colors, type } from '@/ui/theme';

/** Two-tap apply: confirm dates, answer the one question, send. */
export default function Apply() {
  const { roleId, castingId } = useLocalSearchParams<{ roleId: string; castingId: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['casting', castingId], queryFn: () => api<CastingView>(`/castings/${castingId}`), enabled: !!castingId });
  const role = q.data?.roles.find((x) => x.id === roleId);
  const found = q.data && role ? { c: q.data, r: role } : null;
  const [dates, setDates] = useState<string[]>([]);
  const [answer, setAnswer] = useState('');
  const [tape, setTape] = useState('');
  const [done, setDone] = useState<null | { linkedAgencyId: string | null; threadId: string }>(null);

  const send = useMutation({
    mutationFn: () => api<{ id: string; linkedAgencyId: string | null; threadId: string }>('/applications', {
      body: { roleId, confirmedDates: dates, answer: answer.trim() || undefined, selfTapeUrl: tape.trim() || undefined },
    }),
    onSuccess: (res) => {
      setDone(res);
      qc.invalidateQueries({ queryKey: ['castings'] });
      qc.invalidateQueries({ queryKey: ['casting'] });
      qc.invalidateQueries({ queryKey: ['my-applications'] });
      qc.invalidateQueries({ queryKey: ['threads'] });
    },
  });

  if (!found) return <Screen><TopBar onClose />{q.isLoading ? <Loading /> : q.error && !q.data ? <ErrorView error={q.error} retry={q.refetch} /> : <Body>That role isn’t available any more.</Body>}</Screen>;
  const { c, r } = found as { c: CastingView; r: RoleView };
  const allDates = [...(r.fittingDate ? [r.fittingDate] : []), ...r.shootDates];

  if (done) {
    return (
      <Screen footer={<Button title="Done" onPress={() => router.back()} />}>
        <TopBar onClose />
        <View style={{ gap: 14, paddingTop: 24 }}>
          <CircleCheck size={44} color={colors.primary} strokeWidth={1.75} />
          <H1>Sent to {c.posterName}</H1>
          <Body style={{ color: colors.muted }}>You’ll get a notification when they view it, and at every step after.{r.linkedAgency ? ` ${r.linkedAgency} has been copied in.` : ''}</Body>
          <Button kind="outline" title="Open the conversation" onPress={() => router.replace(`/thread/${done.threadId}`)} />
        </View>
      </Screen>
    );
  }

  const needTape = r.selfTape === 'required';
  const tapeOk = tape.trim() === '' || selfTapeHost(tape.trim()) !== null;
  const ready = dates.length === allDates.length && tapeOk && (!needTape || tape.trim() !== '');
  return (
    <Screen footer={<>
      <ErrorText>{send.error?.message}</ErrorText>
      <Button title={`Apply for ${r.fee}`} onPress={() => send.mutate()} busy={send.isPending} disabled={!ready} />
    </>}>
      <TopBar onClose sub={c.title} title={r.name} />
      <View style={{ gap: 20 }}>
        <View style={{ gap: 4 }}>
          <Row gap={8} style={{ alignItems: 'baseline' }}><Text style={type.fee}>{r.fee}</Text><Small>{r.feeNote}</Small></Row>
          <Small>{c.usageLong}</Small>
        </View>
        <View style={{ gap: 4 }}>
          <H2>Can you make these dates?</H2>
          <Small>Tick each one. If you can’t make one, don’t apply: it wastes everyone’s time.</Small>
          {allDates.map((d) => (
            <CheckRow key={d} checked={dates.includes(d)} onToggle={() => setDates(dates.includes(d) ? dates.filter((x) => x !== d) : [...dates, d])}
              label={shortDate(d)} sub={d === r.fittingDate ? 'Fitting' : 'Shoot'} />
          ))}
        </View>
        {r.screeningQuestion ? (
          <Field label={r.screeningQuestion} value={answer} onChangeText={setAnswer} multiline maxLength={500} style={{ minHeight: 0 }} />
        ) : null}
        {r.selfTape !== 'none' ? (
          <Field label={needTape ? 'Self-tape link (required)' : 'Self-tape link (optional)'} value={tape} onChangeText={setTape} autoCapitalize="none" keyboardType="url"
            error={tapeOk ? undefined : 'Use an https link from YouTube, Vimeo or Google Drive.'}
            placeholder="https://" hint="A private YouTube, Vimeo or Drive link. In-app recording is coming." />
        ) : null}
        <View style={{ gap: 4 }}>
          <Label>Sent with your application</Label>
          <Small>Your profile, photos and playing age. Never your phone number or email.</Small>
        </View>
      </View>
    </Screen>
  );
}
