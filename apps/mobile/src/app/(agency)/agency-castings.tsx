import { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { CastingView } from '@/lib/types';
import { CastingCard } from '@/ui/cards';
import { Empty, ErrorView, H1, Loading, Screen, Segmented } from '@/ui/kit';
import { OrgCastingList } from '@/ui/org';
import { colors } from '@/ui/theme';

export default function AgencyCastings() {
  const [tab, setTab] = useState<'open' | 'ours'>('open');
  const header = (
    <View style={{ gap: 14 }}>
      <H1>Castings</H1>
      <Segmented<'open' | 'ours'> value={tab} onChange={setTab} options={[{ value: 'open', label: 'Open castings' }, { value: 'ours', label: 'Posted by us' }]} />
    </View>
  );
  return <Screen scroll={false}>{tab === 'ours' ? <OrgCastingList header={header} /> : <OpenList header={header} />}</Screen>;
}

function OpenList({ header }: { header: React.ReactElement }) {
  const { me } = useAuth();
  const q = useQuery({ queryKey: ['castings', 'all'], queryFn: () => api<CastingView[]>('/castings?filter=all') });
  const rows = (q.data ?? []).filter((c) => c.postedByOrgId !== me?.org?.id && c.roles.some((r) => r.applicationMode === 'open' || r.applicationMode === 'agency_only'));
  return (
    <FlatList
      data={rows}
      keyExtractor={(c) => c.id}
      contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, gap: 12 }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.primary} />}
      ListHeaderComponent={<View style={{ paddingTop: 12, paddingBottom: 4, gap: 12 }}>{header}{q.isLoading ? <Loading /> : q.error && !q.data ? <ErrorView error={q.error} retry={q.refetch} /> : null}</View>}
      renderItem={({ item }) => <CastingCard casting={item} />}
      ListEmptyComponent={q.isLoading || q.error ? undefined : <Empty title="Nothing open to agencies" body="New castings that take agency submissions will appear here." />}
    />
  );
}
