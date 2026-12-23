import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react-native';
import { addDays, type CastingInput } from '@talented/core';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CATEGORY_LABEL, MODE_LABEL } from '@/lib/format';
import { Button, Chip, ErrorText, Divider, Field, H2, Label, RadioCard, RadioGroup, Row, Screen, SwitchRow, TopBar } from '@/ui/kit';
import { colors } from '@/ui/theme';

type Mode = CastingInput['roles'][number]['applicationMode'];
type Unit = CastingInput['roles'][number]['feeUnit'];
interface RoleDraft {
  name: string; description: string; ageMin: string; ageMax: string; fee: string; feeUnit: Unit;
  shootDates: string; fittingDate: string; mode: Mode; question: string; selfTape: 'none' | 'optional' | 'required';
}

const MEDIA = [['tv', 'TV'], ['online', 'Online'], ['social', 'Social'], ['ooh', 'Outdoor'], ['print', 'Print'], ['cinema', 'Cinema']] as const;
const UNITS: Array<[Unit, string]> = [['day', 'Per day'], ['half_day', 'Half day'], ['hour', 'Per hour'], ['project', 'Project']];
const blankRole = (): RoleDraft => ({
  name: '', description: '', ageMin: '25', ageMax: '35', fee: '', feeUnit: 'day',
  shootDates: '', fittingDate: '', mode: 'open', question: '', selfTape: 'none',
});
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export default function Post() {
  const { me } = useAuth();
  const qc = useQueryClient();
  const isAgency = me?.org?.kind === 'agency';
  const today = new Date().toISOString().slice(0, 10);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CastingInput['category']>('tvc');
  const [client, setClient] = useState('');
  const [hidden, setHidden] = useState(false);
  const [descriptor, setDescriptor] = useState('');
  const [location, setLocation] = useState('');
  const [closes, setCloses] = useState(addDays(today, 7));
  const [media, setMedia] = useState<string[]>(['online']);
  const [territory, setTerritory] = useState('Singapore');
  const [months, setMonths] = useState('12');
  const [commission, setCommission] = useState(isAgency ? '20' : '');
  const [roles, setRoles] = useState<RoleDraft[]>([blankRole()]);

  const setRole = (i: number, patch: Partial<RoleDraft>) => setRoles(roles.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const modes: Mode[] = isAgency ? ['open', 'agency_only', 'direct_only', 'roster_only', 'roster_and_freelancers'] : ['open', 'agency_only', 'direct_only'];

  const post = useMutation({
    mutationFn: () => {
      const body: CastingInput = {
        title: title.trim(), category, location: location.trim(),
        closesAt: new Date(`${closes}T23:59:00+08:00`).toISOString(),
        clientName: client.trim() || undefined, clientHidden: hidden || undefined, clientDescriptor: hidden ? descriptor.trim() : undefined,
        usage: { media: media as CastingInput['usage']['media'], territory: territory.trim(), durationMonths: Number(months) },
        agencyCommissionPct: isAgency && commission ? Number(commission) : undefined,
        roles: roles.map((r) => ({
          name: r.name.trim(), description: r.description.trim() || undefined, ageMin: Number(r.ageMin), ageMax: Number(r.ageMax),
          feeCents: Math.round(Number(r.fee) * 100), feeUnit: r.feeUnit,
          shootDates: r.shootDates.split(/[,\s]+/).filter(Boolean), fittingDate: r.fittingDate || undefined,
          applicationMode: r.mode, screeningQuestion: r.question.trim() || undefined, selfTape: r.selfTape,
        })),
      };
      return api<{ id: string }>('/castings', { body });
    },
    onSuccess: ({ id }) => {
      qc.invalidateQueries({ queryKey: ['org-castings'] });
      router.replace(`/applicants/${id}`);
    },
  });

  const rolesOk = roles.every((r) => r.name.trim().length >= 2 && Number(r.fee) > 0 && Number(r.ageMin) >= 18 && Number(r.ageMax) >= Number(r.ageMin)
    && r.shootDates.split(/[,\s]+/).filter(Boolean).every(isDate) && r.shootDates.trim() && (!r.fittingDate || isDate(r.fittingDate)));
  const ready = title.trim().length >= 3 && location.trim().length >= 2 && isDate(closes) && media.length > 0 && Number(months) > 0
    && (!hidden || descriptor.trim().length > 1) && rolesOk;

  return (
    <Screen footer={<>
      <ErrorText>{post.error?.message}</ErrorText>
      <Button title="Post casting" disabled={!ready} busy={post.isPending} onPress={() => post.mutate()} />
    </>}>
      <TopBar onClose title="Post a casting" />
      <View style={{ gap: 18 }}>
        <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Family for telco TVC" />
        <RadioGroup label="Type" style={{ gap: 8 }}>
          <Label>Type</Label>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {Object.entries(CATEGORY_LABEL).map(([v, l]) => <Chip one key={v} label={l} active={category === v} onPress={() => setCategory(v as CastingInput['category'])} />)}
          </Row>
        </RadioGroup>
        <Field label={isAgency ? 'Client' : 'Brand (optional)'} value={client} onChangeText={setClient} placeholder={isAgency ? 'Who came to you' : 'Shown to talent unless hidden'} />
        <SwitchRow label="Hide the client’s name" sub="Talent see a description instead" value={hidden} onChange={setHidden} />
        {hidden ? <Field label="Describe the client" value={descriptor} onChangeText={setDescriptor} placeholder="e.g. a skincare brand" /> : null}
        <Row gap={10}>
          <Field label="Location" value={location} onChangeText={setLocation} placeholder="e.g. Studio, Tai Seng" style={{ flex: 1 }} />
          <Field label="Closes" value={closes} onChangeText={setCloses} placeholder="YYYY-MM-DD" style={{ width: 130 }} />
        </Row>
        <Divider />
        <H2>Usage</H2>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {MEDIA.map(([v, l]) => <Chip key={v} label={l} active={media.includes(v)} onPress={() => setMedia(media.includes(v) ? media.filter((x) => x !== v) : [...media, v])} />)}
        </Row>
        <Row gap={10}>
          <Field label="Territory" value={territory} onChangeText={setTerritory} style={{ flex: 1 }} />
          <Field label="Months" value={months} onChangeText={setMonths} keyboardType="number-pad" style={{ width: 100 }} />
        </Row>
        {isAgency ? <Field label="Agency commission %" value={commission} onChangeText={setCommission} keyboardType="decimal-pad" hint="Shown to talent next to the fee." /> : null}
        {roles.map((r, i) => (
          <View key={i} style={{ gap: 14 }}>
            <Divider />
            <Row style={{ justifyContent: 'space-between' }}>
              <H2>{roles.length > 1 ? `Role ${i + 1}` : 'Role'}</H2>
              {roles.length > 1 ? <Button small kind="ghost" title="Remove" icon={<Trash2 size={16} color={colors.primary800} />} onPress={() => setRoles(roles.filter((_, j) => j !== i))} /> : null}
            </Row>
            <Field label="Role name" value={r.name} onChangeText={(v) => setRole(i, { name: v })} placeholder="e.g. Dad, 35–45" />
            <Field label="What you’re looking for (optional)" value={r.description} onChangeText={(v) => setRole(i, { description: v })} multiline />
            <Row gap={10}>
              <Field label="Age from" value={r.ageMin} onChangeText={(v) => setRole(i, { ageMin: v })} keyboardType="number-pad" style={{ flex: 1 }} />
              <Field label="to" value={r.ageMax} onChangeText={(v) => setRole(i, { ageMax: v })} keyboardType="number-pad" style={{ flex: 1 }} />
              <Field label="Fee (S$)" value={r.fee} onChangeText={(v) => setRole(i, { fee: v })} keyboardType="decimal-pad" style={{ flex: 1.3 }} />
            </Row>
            <RadioGroup label="The fee is" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {UNITS.map(([v, l]) => <Chip one key={v} label={l} active={r.feeUnit === v} onPress={() => setRole(i, { feeUnit: v })} />)}
            </RadioGroup>
            <Field label="Shoot dates" value={r.shootDates} onChangeText={(v) => setRole(i, { shootDates: v })} placeholder="YYYY-MM-DD, YYYY-MM-DD" />
            <Field label="Fitting date (optional)" value={r.fittingDate} onChangeText={(v) => setRole(i, { fittingDate: v })} placeholder="YYYY-MM-DD" />
            <RadioGroup label="Who can apply" style={{ gap: 14 }}>
            <Label>Who can apply</Label>
            {modes.map((m) => <RadioCard key={m} title={MODE_LABEL[m]!} selected={r.mode === m} onPress={() => setRole(i, { mode: m })}
              sub={m === 'open' ? 'Talent apply directly; represented talent are linked to their agency' : undefined} />)}
            </RadioGroup>
            <Field label="One screening question (optional)" value={r.question} onChangeText={(v) => setRole(i, { question: v })} placeholder="e.g. Can you drive manual?" />
            <Label>Self-tape</Label>
            <RadioGroup label="Self-tape" style={{ flexDirection: 'row', gap: 8 }}>
              {(['none', 'optional', 'required'] as const).map((v) => <Chip one key={v} label={v[0]!.toUpperCase() + v.slice(1)} active={r.selfTape === v} onPress={() => setRole(i, { selfTape: v })} />)}
            </RadioGroup>
          </View>
        ))}
        {roles.length < 10 ? <Button kind="outline" title="Add another role" icon={<Plus size={18} color={colors.ink} />} onPress={() => setRoles([...roles, blankRole()])} /> : null}
      </View>
    </Screen>
  );
}
