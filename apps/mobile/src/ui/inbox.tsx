import { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { router } from 'expo-router';
import { useThreads } from '@/lib/hooks';
import { Divider, Empty, ErrorView, H1, Loading, Screen, Segmented, Small } from './kit';
import { ThreadRow } from './cards';
import { colors } from './theme';

type F = 'all' | 'reply' | 'unread';

export function InboxScreen({ intro }: { intro?: string }) {
  const q = useThreads();
  const [f, setF] = useState<F>('all');
  const rows = (q.data ?? []).filter((t) => (f === 'reply' ? t.needsReply : f === 'unread' ? t.unread > 0 : true));
  return (
    <Screen scroll={false}>
      <View style={{ paddingHorizontal: 20, paddingTop: 12, gap: 14, paddingBottom: 8 }}>
        <H1>Inbox</H1>
        <Segmented<F> value={f} onChange={setF} options={[
          { value: 'all', label: 'All' },
          { value: 'reply', label: `Needs reply${q.data ? ` · ${q.data.filter((t) => t.needsReply).length}` : ''}` },
          { value: 'unread', label: 'Unread' },
        ]} />
        {intro ? <Small>{intro}</Small> : null}
      </View>
      {q.isLoading ? <Loading /> : q.error && !q.data ? <ErrorView error={q.error} retry={q.refetch} /> : (
        <FlatList
          data={rows}
          keyExtractor={(t) => t.id}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.primary} />}
          ItemSeparatorComponent={() => <Divider style={{ marginLeft: 76 }} />}
          renderItem={({ item }) => <ThreadRow thread={item} onPress={() => router.push(`/thread/${item.id}`)} />}
          ListEmptyComponent={<View style={{ paddingHorizontal: 20 }}><Empty title="Nothing here yet" body="Messages about castings and callbacks will show up here." /></View>}
        />
      )}
    </Screen>
  );
}
