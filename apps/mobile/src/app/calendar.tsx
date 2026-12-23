import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays } from '@talented/core';
import { api } from '@/lib/api';
import { dayOfMonth, shortDate } from '@/lib/format';
import { Body, Button, ErrorText, ErrorView, H1, Loading, Row, Screen, Small, TIGHT, TopBar } from '@/ui/kit';
import { colors, fonts } from '@/ui/theme';

type State = 'free' | 'hold' | 'booked';
const NEXT: Record<string, State> = { none: 'free', free: 'hold', hold: 'booked', booked: 'free' };
const LOOK: Record<string, { bg: string; fg: string; label: string }> = {
  none: { bg: colors.surface, fg: colors.muted, label: 'Not set' },
  free: { bg: colors.primary100, fg: colors.primary800, label: 'Free' },
  hold: { bg: colors.coral, fg: colors.ink, label: 'On hold' },
  booked: { bg: colors.ink, fg: '#FFF', label: 'Booked' },
};

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function Calendar() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['availability'], queryFn: () => api<Array<{ date: string; state: State }>>('/me/availability') });
  const [edits, setEdits] = useState<Record<string, State>>({});
  const [saved, setSaved] = useState(false);
  const start = localToday();
  const days = useMemo(() => Array.from({ length: 28 }, (_, i) => addDays(start, i)), [start]);
  const stateOf = (d: string) => edits[d] ?? q.data?.find((x) => x.date === d)?.state ?? 'none';
  const save = useMutation({
    mutationFn: () => api('/me/availability', { method: 'PUT', body: { days: Object.entries(edits).map(([date, state]) => ({ date, state })) } }),
    // Edits go only once the saved calendar is back, so a refresh in the background can't lose them.
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['availability'] }); setEdits({}); setSaved(true); },
  });
  const pad = (new Date(start + 'T00:00:00Z').getUTCDay() + 6) % 7; // Monday first
  const changed = Object.keys(edits).length;
  return (
    <Screen footer={<Button title={changed ? `Save ${changed} change${changed > 1 ? 's' : ''}` : saved ? 'Saved' : 'Save'} disabled={!changed} busy={save.isPending} onPress={() => save.mutate()} />}>
      <TopBar />
      <View style={{ gap: 16 }}>
        <View style={{ gap: 6 }}>
          <H1>My calendar</H1>
          <Body style={{ color: colors.muted }}>Tap a day to change it. Your agency sees this before submitting you, and castings check for clashes.</Body>
        </View>
        <Row gap={12} style={{ flexWrap: 'wrap' }}>
          {(['free', 'hold', 'booked'] as const).map((k) => (
            <Row key={k} gap={6}><View style={[st.key, { backgroundColor: LOOK[k]!.bg }]} /><Small>{LOOK[k]!.label}</Small></Row>
          ))}
        </Row>
        {q.isLoading ? <Loading /> : !q.data ? <ErrorView error={q.error} retry={q.refetch} /> : (
          <View style={st.grid}>
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <Text key={i} aria-hidden {...TIGHT} style={st.head}>{d}</Text>)}
            {Array.from({ length: pad }, (_, i) => <View key={`p${i}`} style={st.cell} />)}
            {days.map((d) => {
              const s = stateOf(d);
              const look = LOOK[s]!;
              return (
                <Pressable key={d} onPress={() => { setSaved(false); setEdits({ ...edits, [d]: NEXT[s]! }); }} style={st.cell}
                  accessibilityRole="button" accessibilityLabel={`${shortDate(d)}: ${look.label}`} accessibilityHint={`Changes it to ${LOOK[NEXT[s]!]!.label.toLowerCase()}`}>
                  <View style={[st.day, { backgroundColor: look.bg }, d === start && { borderWidth: 2, borderColor: colors.primary }]}>
                    <Text {...TIGHT} style={[st.num, { color: look.fg }]}>{dayOfMonth(d)}</Text>
                    <Text {...TIGHT} style={[st.wd, { color: look.fg }]}>{s === 'none' ? '–' : s === 'hold' ? 'Hold' : look.label}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
        <ErrorText>{save.error?.message}</ErrorText>
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  key: { width: 14, height: 14, borderRadius: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  head: { width: `${100 / 7}%`, textAlign: 'center', fontFamily: fonts.bodySemi, fontSize: 12, color: colors.muted, paddingBottom: 6 },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 3 },
  day: { flex: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  num: { fontFamily: fonts.heading, fontSize: 16 },
  wd: { fontFamily: fonts.body, fontSize: 10 },
});
