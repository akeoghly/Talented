import { useState } from 'react';
import { Share, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react-native';
import { api } from '@/lib/api';
import type { RosterWeek } from '@/lib/types';
import { shortDate } from '@/lib/format';
import { Body, Button, CheckRow, Divider, ErrorText, ErrorView, Field, H1, H2, Loading, Portrait, Screen, Small, SwitchRow, TopBar } from '@/ui/kit';
import { colors, type } from '@/ui/theme';

type Show = { photos: boolean; sizes: boolean; reels: boolean; rates: boolean };

export default function NewPackage() {
  const qc = useQueryClient();
  const roster = useQuery({ queryKey: ['roster', null], queryFn: () => api<RosterWeek>('/agency/roster') });
  const [title, setTitle] = useState('');
  const [client, setClient] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [show, setShow] = useState<Show>({ photos: true, sizes: true, reels: false, rates: false });
  const make = useMutation({
    mutationFn: () => api<{ url: string; expiresAt: string }>('/packages', { body: { title, clientName: client, talentIds: picked, show, expiresInDays: 14 } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['packages'] }),
  });

  if (make.data) {
    const { url, expiresAt } = make.data;
    return (
      <Screen footer={<>
        <Button title="Share link" onPress={() => Share.share({ message: `${title}: ${url}`, url })} />
        <Button kind="ghost" small title="Done" onPress={() => router.back()} />
      </>}>
        <TopBar onClose />
        <View style={{ gap: 14, paddingTop: 24 }}>
          <CircleCheck size={44} color={colors.primary} strokeWidth={1.75} />
          <H1>Package ready</H1>
          <Body style={{ color: colors.muted }}>{client} can open it without an account. It never shows contact details and expires on {shortDate(expiresAt)}. You can turn it off any time in Packages.</Body>
          <Text selectable style={[type.small, { color: colors.ink }]}>{url}</Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen footer={<>
      <ErrorText>{make.error?.message}</ErrorText>
      <Button title={`Create link${picked.length ? ` · ${picked.length} talent` : ''}`} busy={make.isPending}
        disabled={title.trim().length < 2 || client.trim().length < 2 || !picked.length} onPress={() => make.mutate()} />
    </>}>
      <TopBar onClose title="New package" />
      <View style={{ gap: 16 }}>
        <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Lookbook options, March" />
        <Field label="Client" value={client} onChangeText={setClient} placeholder="Who it’s for" />
        <H2>Show</H2>
        {/* Reels and rates aren't collected yet, so there's nothing to show or hide. */}
        {(['photos', 'sizes'] as const).map((k) => (
          <SwitchRow key={k} label={{ photos: 'Photos', sizes: 'Height and languages' }[k]}
            value={show[k]} onChange={(v) => setShow({ ...show, [k]: v })} />
        ))}
        <H2>Talent</H2>
        {roster.isLoading ? <Loading /> : !roster.data ? <ErrorView error={roster.error} retry={roster.refetch} />
          : roster.data.talent.length === 0 ? <Small>No one on your roster yet, so there’s no one to add.</Small> : (roster.data?.talent ?? []).map((t, i) => (
          <View key={t.id}>
            {i ? <Divider /> : null}
            <CheckRow checked={picked.includes(t.id)} label={t.name} sub={t.divisions.join(', ').toUpperCase()}
              onToggle={() => setPicked(picked.includes(t.id) ? picked.filter((x) => x !== t.id) : [...picked, t.id])}
              right={<Portrait tone={t.tone} uri={t.photo} size={36} />} />
          </View>
        ))}
      </View>
    </Screen>
  );
}
