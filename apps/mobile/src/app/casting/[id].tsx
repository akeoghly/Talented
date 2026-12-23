import { useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Flag, Link2 } from 'lucide-react-native';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { CastingView, RoleView } from '@/lib/types';
import { CATEGORY_LABEL, closesLabel, MODE_LABEL, shortDate } from '@/lib/format';
import { Verified } from '@/ui/cards';
import { Body, Button, Divider, ErrorText, ErrorView, Fact, H1, H3, Label, Loading, Pill, Row, Screen, Small, TopBar } from '@/ui/kit';
import { colors, type } from '@/ui/theme';
import { ReportSheet, type ReportSubject } from '@/ui/safety';

export default function CastingDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { role, me } = useAuth();
  const qc = useQueryClient();
  const [reporting, setReporting] = useState<ReportSubject | null>(null);
  const q = useQuery({ queryKey: ['casting', id], queryFn: () => api<CastingView>(`/castings/${id}`) });
  const close = useMutation({
    mutationFn: () => api(`/castings/${id}/close`, { method: 'POST' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['casting', id] }); qc.invalidateQueries({ queryKey: ['org-castings'] }); },
  });
  const c = q.data;
  const mine = !!c && !!me?.org && c.postedByOrgId === me.org.id;

  if (q.isLoading) return <Screen><TopBar /><Loading /></Screen>;
  if (!c) return <Screen><TopBar /><ErrorView error={q.error} retry={q.refetch} /></Screen>;
  const closes = closesLabel(c.closesAt);

  return (
    <Screen footer={mine ? (<>
      <ErrorText>{close.error?.message}</ErrorText>
      <Row gap={8}>
        <Button title="Applicants" onPress={() => router.push(`/applicants/${c.id}`)} style={{ flex: 1 }} />
        {c.status === 'open' ? <Button kind="outline" title="Close" busy={close.isPending} onPress={() => close.mutate()} /> : null}
      </Row>
    </>) : undefined}>
      <TopBar sub={CATEGORY_LABEL[c.category]} />
      <View style={{ gap: 16 }}>
        <View style={{ gap: 6 }}>
          <Row gap={6}>
            <Small>{c.posterName}</Small>
            {c.posterVerified ? <Verified /> : null}
            {c.posterType === 'agency' ? <Small>· agency</Small> : null}
          </Row>
          <H1>{c.title}</H1>
          {c.client ? <Body style={{ color: colors.muted }}>For {c.client}</Body> : null}
        </View>
        <Row gap={12} style={{ alignItems: 'flex-start' }}>
          <Fact label="Usage" value={c.usageLong} />
          <Fact label="Location" value={c.location} />
        </Row>
        <Row gap={12} style={{ alignItems: 'flex-start' }}>
          <Fact label="Closes" value={c.status === 'open' ? `${shortDate(c.closesAt)} · ${closes.text.replace('Closes ', '')}` : 'Closed'} />
          <Fact label="Agency fee" value={c.agencyCommissionPct ? `${c.agencyCommissionPct}% from fee` : 'None'} />
        </Row>
        <Divider />
        <Label>{c.roles.length === 1 ? 'The role' : `${c.roles.length} roles`}</Label>
        {c.roles.map((r, i) => (
          <View key={r.id} style={{ gap: 16 }}>
            <RoleBlock role={r} casting={c} viewer={role} myOrgId={me?.org?.id ?? null} />
            {i < c.roles.length - 1 ? <Divider /> : null}
          </View>
        ))}
        {c.postedByOrgId !== me?.org?.id ? (
          <Button kind="ghost" small title="Report this casting" icon={<Flag size={16} color={colors.primary800} />}
            onPress={() => setReporting({ type: 'casting', id: c.id, label: 'this casting' })} />
        ) : null}
        <ReportSheet subject={reporting} onClose={() => setReporting(null)} />
      </View>
    </Screen>
  );
}

function RoleBlock({ role: r, casting: c, viewer, myOrgId }: { role: RoleView; casting: CastingView; viewer: string | null; myOrgId: string | null }) {
  const agencyCanSubmit = viewer === 'agency' && c.status === 'open' && (
    r.applicationMode === 'open' || r.applicationMode === 'agency_only' ||
    ((r.applicationMode === 'roster_only' || r.applicationMode === 'roster_and_freelancers') && c.postedByOrgId === myOrgId));
  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: 16, padding: 16, gap: 12 }}>
      <View style={{ gap: 2 }}>
        <H3>{r.name}</H3>
        <Small>Age {r.ageMin}–{r.ageMax}{r.languages.length ? ` · ${r.languages.join(', ')}` : ''}</Small>
      </View>
      <Row gap={8} style={{ alignItems: 'baseline' }}>
        <Text style={type.fee}>{r.fee}</Text>
        <Small>{r.feeNote}</Small>
      </Row>
      {r.description ? <Body>{r.description}</Body> : null}
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <Fact label="Shoot" value={r.shootDates.map(shortDate).join(', ')} />
        <Fact label="Fitting" value={r.fittingDate ? shortDate(r.fittingDate) : 'None'} />
      </Row>
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        <Pill text={MODE_LABEL[r.applicationMode] ?? r.applicationMode} />
        {r.selfTape !== 'none' ? <Pill text={r.selfTape === 'required' ? 'Self-tape required' : 'Self-tape optional'} /> : null}
      </Row>
      {r.fit?.length ? <Text style={[type.small, { color: colors.primary800 }]}>{r.fit.join(' · ')}</Text> : null}

      {viewer === 'talent' ? (
        r.myApplication ? (
          <Pill text={`Applied · ${r.myApplication.status}`} tone="violet" />
        ) : r.canApply ? (
          <View style={{ gap: 8 }}>
            {r.linkedAgency ? (
              <Row gap={6}><Link2 size={16} color={colors.muted} /><Small style={{ flex: 1 }}>{r.linkedAgency} will be copied and credited.</Small></Row>
            ) : null}
            <Button title="Apply" onPress={() => router.push({ pathname: '/apply/[roleId]', params: { roleId: r.id, castingId: c.id } })} />
          </View>
        ) : r.blockedReason ? (
          <Row gap={8} style={{ alignItems: 'flex-start' }}><Ban size={18} color={colors.muted} /><Small style={{ flex: 1 }}>{r.blockedReason}</Small></Row>
        ) : null
      ) : null}
      {agencyCanSubmit ? <Button kind="ink" title="Submit from roster" onPress={() => router.push({ pathname: '/submit/[roleId]', params: { roleId: r.id, castingId: c.id } })} /> : null}
    </View>
  );
}
