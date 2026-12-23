import { useState } from 'react';
import { FlatList, RefreshControl, ScrollView, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { CastingView } from '@/lib/types';
import { CastingCard } from '@/ui/cards';
import { Chip, Empty, ErrorView, H1, Loading, Screen, Small } from '@/ui/kit';
import { colors } from '@/ui/theme';

const FILTERS = [
  ['all', 'All'], ['closing', 'Closing soon'], ['tvc', 'TVC'], ['ecom', 'E-com'], ['print', 'Print'], ['event', 'Event'],
] as const;
type Filter = (typeof FILTERS)[number][0];

export default function Castings() {
  const { me } = useAuth();
  const [filter, setFilter] = useState<Filter>('all');
  const q = useQuery({ queryKey: ['castings', filter], queryFn: () => api<CastingView[]>(`/castings?filter=${filter}`) });
  const rep = me?.representation;
  return (
    <Screen scroll={false}>
      <FlatList
        data={q.data ?? []}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, gap: 12 }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.primary} />}
        ListHeaderComponent={
          <View style={{ gap: 14, paddingTop: 12, paddingBottom: 4 }}>
            <View style={{ gap: 4 }}>
              <H1>Castings</H1>
              <Small>{rep ? `Represented by ${rep.agencyName}. ${rep.directRule === 'through_me' ? 'They submit you to castings.' : 'They’re copied on direct applications.'}` : 'Every poster is a verified business. Fees shown before you apply.'}</Small>
            </View>
            <ScrollView accessibilityRole="radiogroup" accessibilityLabel="Show" horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
              {FILTERS.map(([v, l]) => <Chip one key={v} label={l} active={filter === v} onPress={() => setFilter(v)} />)}
            </ScrollView>
            {q.isLoading ? <Loading /> : q.error && !q.data ? <ErrorView error={q.error} retry={q.refetch} /> : null}
          </View>
        }
        renderItem={({ item }) => <CastingCard casting={item} />}
        ListEmptyComponent={q.isLoading || q.error ? undefined : <Empty title="No castings match" body="Try another filter. New castings usually land on weekday mornings." />}
      />
    </Screen>
  );
}
