import { useState } from 'react';
import { FlatList, ScrollView, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { ScoutResult } from '@/lib/types';
import { Chip, Divider, Empty, ErrorView, H1, Label, Loading, Portrait, Row, Screen, Small } from '@/ui/kit';
import { type } from '@/ui/theme';

const LANGS = ['English', 'Mandarin', 'Malay', 'Tamil'];
const WORK = [['acting', 'Acting'], ['modelling', 'Modelling'], ['hosting', 'Hosting'], ['voiceover', 'Voice'], ['kol', 'KOL']] as const;

export default function Scout() {
  const [lang, setLang] = useState<string | null>(null);
  const [work, setWork] = useState<string | null>(null);
  const qs = new URLSearchParams({ ...(lang ? { language: lang } : {}), ...(work ? { workType: work } : {}) }).toString();
  const q = useQuery({ queryKey: ['scout', qs], queryFn: () => api<ScoutResult[]>(`/agency/scout${qs ? `?${qs}` : ''}`) });
  return (
    <Screen scroll={false}>
      <FlatList
        data={q.data ?? []}
        keyExtractor={(t) => t.id}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 20, paddingTop: 12, gap: 12, paddingBottom: 8 }}>
            <View style={{ gap: 4 }}>
              <H1>Scout</H1>
              <Small>Freelance talent who said they’re open to representation. Represented talent never appear here.</Small>
            </View>
            <Label>Language</Label>
            <ScrollView accessibilityLabel="Language" horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
              {LANGS.map((l) => <Chip key={l} label={l} active={lang === l} onPress={() => setLang(lang === l ? null : l)} />)}
            </ScrollView>
            <Label>Work</Label>
            <ScrollView accessibilityLabel="Work" horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
              {WORK.map(([v, l]) => <Chip key={v} label={l} active={work === v} onPress={() => setWork(work === v ? null : v)} />)}
            </ScrollView>
            {q.isLoading ? <Loading /> : q.error && !q.data ? <ErrorView error={q.error} retry={q.refetch} /> : null}
          </View>
        }
        ItemSeparatorComponent={() => <Divider style={{ marginLeft: 92 }} />}
        renderItem={({ item: t }) => (
          <Row gap={14} style={{ paddingHorizontal: 20, paddingVertical: 12 }}>
            <Portrait tone={t.tone} uri={t.photo} size={{ w: 58, h: 72 }} radius={10} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={type.h3}>{t.name}</Text>
              <Small>Playing {t.playingAgeMin}–{t.playingAgeMax}{t.heightCm ? ` · ${t.heightCm} cm` : ''} · {t.region}</Small>
              <Small numberOfLines={1}>{t.languages.join(', ')} · {t.workTypes.join(', ')}{t.hasReel ? ' · reel' : ''}</Small>
            </View>
          </Row>
        )}
        ListEmptyComponent={q.isLoading || q.error ? undefined : <View style={{ paddingHorizontal: 20 }}><Empty title="No one matches" body="Loosen a filter to see more freelancers." /></View>}
        ListFooterComponent={<Small style={{ padding: 20 }}>Invitations to join your roster are coming in the next release.</Small>}
      />
    </Screen>
  );
}
