import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { addDays } from '@talented/core';
import { ChevronLeft, ChevronRight, Package } from 'lucide-react-native';
import { api } from '@/lib/api';
import type { RosterWeek } from '@/lib/types';
import { dayOfMonth, shortDate, weekdayLetter } from '@/lib/format';
import { Button, Divider, ErrorView, H1, Loading, Portrait, Row, Screen, Small } from '@/ui/kit';
import { colors, fonts, type } from '@/ui/theme';

const CELL: Record<string, string> = { booked: colors.ink, hold: colors.coral, free: colors.primary100 };

export default function Roster() {
  const [from, setFrom] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['roster', from], queryFn: () => api<RosterWeek>(`/agency/roster${from ? `?from=${from}` : ''}`) });
  const nudge = useMutation({ mutationFn: () => api<{ nudged: number }>('/agency/nudge', { method: 'POST' }) });
  const w = q.data;
  return (
    <Screen scroll={false}>
      <FlatList
        data={w?.talent ?? []}
        keyExtractor={(t) => t.id}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.primary} />}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 20, paddingTop: 12, gap: 14, paddingBottom: 8 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <H1>Roster</H1>
              <Button small kind="outline" title="Package" icon={<Package size={18} color={colors.ink} />} onPress={() => router.push('/package-new')} />
            </Row>
            {w ? (
              <Row style={{ justifyContent: 'space-between' }}>
                <Pressable onPress={() => setFrom(addDays(w.from, -7))} hitSlop={8} accessibilityLabel="Previous week" style={st.arrow}><ChevronLeft size={22} color={colors.ink} /></Pressable>
                <Text style={type.bodyMedium}>{shortDate(w.from)} – {shortDate(w.to)}</Text>
                <Pressable onPress={() => setFrom(addDays(w.from, 7))} hitSlop={8} accessibilityLabel="Next week" style={st.arrow}><ChevronRight size={22} color={colors.ink} /></Pressable>
              </Row>
            ) : null}
            {w && w.staleCount > 0 ? (
              <View style={st.stale}>
                <Small style={{ flex: 1, color: colors.ink }}>{nudge.data ? `Asked ${nudge.data.nudged} to update their calendar.` : `${w.staleCount} haven’t filled in the next two weeks.`}</Small>
                {!nudge.data ? <Button small kind="ink" title="Nudge" busy={nudge.isPending} onPress={() => nudge.mutate()} /> : null}
              </View>
            ) : null}
            {w ? (
              <Row gap={0} style={{ paddingLeft: 140 }}>
                {w.dates.map((d) => (
                  <View key={d} style={{ flex: 1, alignItems: 'center' }}>
                    <Text style={st.wd}>{weekdayLetter(d)}</Text>
                    <Text style={st.dn}>{dayOfMonth(d)}</Text>
                  </View>
                ))}
              </Row>
            ) : null}
            {q.isLoading ? <Loading /> : q.error ? <ErrorView error={q.error} retry={q.refetch} /> : null}
          </View>
        }
        ItemSeparatorComponent={() => <Divider style={{ marginHorizontal: 20 }} />}
        renderItem={({ item: t }) => (
          <Pressable onPress={() => router.push(`/talent/${t.id}`)} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 10 }} accessibilityRole="button">
            <Row gap={10} style={{ width: 140 }}>
              <Portrait tone={t.tone} uri={t.photo} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={type.bodyMedium} numberOfLines={1}>{t.name.split(' ')[0]}</Text>
                <Small numberOfLines={1}>{t.status ?? (t.calendarStale ? 'Calendar empty' : ' ')}</Small>
              </View>
            </Row>
            {t.week.map((s, i) => (
              <View key={i} style={{ flex: 1, alignItems: 'center' }}>
                <View style={[st.cell, s ? { backgroundColor: CELL[s] } : { borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed' }]}
                  accessibilityLabel={`${w ? shortDate(w.dates[i]!) : ''}: ${s ?? 'not set'}`} />
              </View>
            ))}
          </Pressable>
        )}
        ListFooterComponent={w ? (
          <Row gap={14} style={{ paddingHorizontal: 20, paddingTop: 16 }}>
            {(['free', 'hold', 'booked'] as const).map((k) => <Row key={k} gap={6}><View style={[st.key, { backgroundColor: CELL[k] }]} /><Small>{k === 'hold' ? 'On hold' : k[0]!.toUpperCase() + k.slice(1)}</Small></Row>)}
          </Row>
        ) : undefined}
      />
    </Screen>
  );
}

const st = StyleSheet.create({
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  stale: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 14, padding: 12, borderLeftWidth: 4, borderLeftColor: colors.coral },
  wd: { fontFamily: fonts.bodySemi, fontSize: 11, color: colors.muted },
  dn: { fontFamily: fonts.heading, fontSize: 14, color: colors.ink },
  cell: { width: 24, height: 24, borderRadius: 6 },
  key: { width: 14, height: 14, borderRadius: 4 },
});
