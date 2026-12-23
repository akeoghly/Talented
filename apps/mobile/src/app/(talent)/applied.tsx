import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { isOpenStatus, type ApplicationStatus } from '@talented/core';
import { api } from '@/lib/api';
import type { MyApplication } from '@/lib/types';
import { shortDate } from '@/lib/format';
import { Divider, Empty, ErrorView, H1, Loading, Pill, Row, Screen, Segmented, Small } from '@/ui/kit';
import { colors, type } from '@/ui/theme';

const STEPS: ApplicationStatus[] = ['sent', 'viewed', 'shortlisted', 'callback', 'booked'];

function Progress({ status }: { status: ApplicationStatus }) {
  const at = STEPS.indexOf(status);
  return (
    <View style={{ flexDirection: 'row', gap: 4, marginTop: 10 }} aria-label={`Stage ${at + 1} of ${STEPS.length}`}>
      {STEPS.map((s, i) => <View key={s} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: at >= i ? colors.primary : colors.segment }} />)}
    </View>
  );
}

export default function Applied() {
  const [tab, setTab] = useState<'open' | 'past'>('open');
  const q = useQuery({ queryKey: ['my-applications'], queryFn: () => api<MyApplication[]>('/me/applications') });
  const rows = (q.data ?? []).filter((a) => (tab === 'open' ? isOpenStatus(a.status) : !isOpenStatus(a.status)));
  return (
    <Screen scroll={false}>
      <View style={{ paddingHorizontal: 20, paddingTop: 12, gap: 14, paddingBottom: 8 }}>
        <H1>Applied</H1>
        <Segmented<'open' | 'past'> value={tab} onChange={setTab} options={[{ value: 'open', label: 'In progress' }, { value: 'past', label: 'Past' }]} />
      </View>
      {q.isLoading ? <Loading /> : q.error && !q.data ? <ErrorView error={q.error} retry={q.refetch} /> : (
        <FlatList
          data={rows}
          keyExtractor={(a) => a.id}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.primary} />}
          ItemSeparatorComponent={() => <Divider style={{ marginHorizontal: 20 }} />}
          renderItem={({ item: a }) => (
            <Pressable onPress={() => router.push(`/casting/${a.casting.id}`)} style={{ paddingHorizontal: 20, paddingVertical: 16 }} accessibilityRole="button">
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={type.h3} numberOfLines={1}>{a.casting.title}</Text>
                  <Small numberOfLines={1}>{a.role.name} · {a.role.fee} · {a.role.shootDates[0] ? shortDate(a.role.shootDates[0]) : 'TBC'}</Small>
                </View>
                <Pill text={a.statusLabel} tone={a.status === 'booked' ? 'ink' : a.status === 'callback' ? 'coral' : a.status === 'shortlisted' ? 'violet' : 'neutral'} />
              </Row>
              {isOpenStatus(a.status) ? <Progress status={a.status} /> : null}
              {a.source === 'agency_submission' ? <Small style={{ marginTop: 8 }}>Submitted by your agency</Small> : null}
            </Pressable>
          )}
          ListEmptyComponent={<View style={{ paddingHorizontal: 20 }}><Empty title={tab === 'open' ? 'Nothing in progress' : 'No past applications'} body="When you apply, you’ll see each stage here, from sent to booked." /></View>}
        />
      )}
    </Screen>
  );
}
