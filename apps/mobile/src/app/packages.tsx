import { Alert, FlatList, Platform, RefreshControl, Share, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { PackageView } from '@/lib/types';
import { shortDate } from '@/lib/format';
import { Button, Divider, Empty, ErrorText, ErrorView, Loading, Pill, Row, Screen, Small, TopBar } from '@/ui/kit';
import { colors, type } from '@/ui/theme';

/** The agency's client links: who opened them, and a way to turn each one off (F9). */
export default function Packages() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['packages'], queryFn: () => api<PackageView[]>('/packages') });
  const off = useMutation({
    mutationFn: (id: string) => api(`/packages/${id}/revoke`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['packages'] }),
  });
  const turnOff = (p: PackageView) => {
    const text = `${p.clientName} won’t be able to open “${p.title}” any more. This can’t be undone, but you can make a new link.`;
    if (Platform.OS === 'web') { if (globalThis.confirm(`Turn off this link? ${text}`)) off.mutate(p.id); return; }
    Alert.alert('Turn off this link?', text, [{ text: 'Cancel', style: 'cancel' }, { text: 'Turn off', style: 'destructive', onPress: () => off.mutate(p.id) }]);
  };
  return (
    <Screen scroll={false} footer={<Button title="New package" onPress={() => router.push('/package-new')} />}>
      <TopBar title="Packages" />
      {q.isLoading ? <Loading /> : !q.data ? <ErrorView error={q.error} retry={q.refetch} /> : (
        <FlatList
          data={q.data}
          keyExtractor={(p) => p.id}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.primary} />}
          ListHeaderComponent={<View style={{ paddingHorizontal: 20 }}><ErrorText>{off.error?.message}</ErrorText></View>}
          ItemSeparatorComponent={() => <Divider style={{ marginHorizontal: 20 }} />}
          renderItem={({ item: p }) => <Item p={p} busy={off.isPending && off.variables === p.id} onTurnOff={() => turnOff(p)} />}
          ListEmptyComponent={<View style={{ paddingHorizontal: 20 }}><Empty title="No packages yet" body="Pick talent from your roster and send a client one private link." /></View>}
        />
      )}
    </Screen>
  );
}

function Item({ p, busy, onTurnOff }: { p: PackageView; busy: boolean; onTurnOff(): void }) {
  const state = p.revokedAt ? 'Turned off' : new Date(p.expiresAt).getTime() < Date.now() ? 'Expired' : null;
  return (
    <View style={{ paddingHorizontal: 20, paddingVertical: 14, gap: 8 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.h3} accessibilityRole="header">{p.title}</Text>
          <Small>For {p.clientName} · {p.talentIds.length} talent{state ? '' : ` · until ${shortDate(p.expiresAt)}`}</Small>
          <Small>{p.viewCount ? `Opened ${p.viewCount === 1 ? 'once' : `${p.viewCount} times`}${p.lastViewedAt ? `, last on ${shortDate(p.lastViewedAt)}` : ''}` : 'Not opened yet'}</Small>
        </View>
        {state ? <Pill text={state} /> : null}
      </Row>
      {state ? null : (
        <Row gap={8}>
          <Button small kind="outline" title="Share link" onPress={() => { void Share.share({ message: `${p.title}: ${p.url}`, url: p.url }).catch(() => undefined); }} />
          <Button small kind="ghost" title="Turn off link" busy={busy} onPress={onTurnOff} />
        </Row>
      )}
    </View>
  );
}
