import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { TERMS_VERSION, type Role } from '@talented/core';
import { api } from '@/lib/api';
import { homeFor, useAuth } from '@/lib/auth';
import { Body, Button, CheckRow, Chip, ErrorText, Field, H1, Label, RadioCard, RadioGroup, Screen, Small } from '@/ui/kit';
import { LegalLink } from '@/ui/legal';
import { colors } from '@/ui/theme';
import { LANGS, toggle, WORK } from '@/lib/options';


export default function Setup() {
  const { me, refresh, switchRole, signOut } = useAuth();
  const [kind, setKind] = useState<Role>('talent');
  const [name, setName] = useState(me?.user.name ?? '');
  const [dob, setDob] = useState('');
  const [work, setWork] = useState<string[]>([]);
  const [langs, setLangs] = useState<string[]>(['English']);
  const [region, setRegion] = useState('');
  const [orgName, setOrgName] = useState('');
  const [uen, setUen] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);


  const submit = async () => {
    setBusy(true); setError(null);
    try {
      if (kind === 'talent') {
        await api('/me/talent', { body: { name, dateOfBirth: dob, workTypes: work, languages: langs, region, termsVersion: TERMS_VERSION } });
      } else {
        await api('/orgs', { body: { kind, name: orgName, uen, yourName: name, termsVersion: TERMS_VERSION } });
      }
      await refresh();
      await switchRole(kind);
      router.replace(homeFor(kind) as never);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally { setBusy(false); }
  };

  const ready = agreed && (kind === 'talent'
    ? name.trim().length >= 2 && /^\d{4}-\d{2}-\d{2}$/.test(dob) && work.length > 0 && langs.length > 0 && region.trim().length >= 2
    : name.trim().length >= 2 && orgName.trim().length >= 2 && uen.trim().length >= 9);

  return (
    <Screen footer={<><Button title={kind === 'talent' ? 'Create my profile' : 'Send for verification'} onPress={submit} busy={busy} disabled={!ready} />
      <Button kind="ghost" small title="Sign out" onPress={signOut} /></>}>
      <View style={{ gap: 20, paddingTop: 24 }}>
        <View style={{ gap: 6 }}>
          <H1>Set up your account</H1>
          <Body style={{ color: colors.muted }}>{me?.user.email}</Body>
        </View>
        <RadioGroup label="What kind of account" style={{ gap: 8 }}>
          <RadioCard title="I’m talent" sub="Actors, models, hosts, voice and KOLs, 18+" selected={kind === 'talent'} onPress={() => setKind('talent')} />
          <RadioCard title="I run an agency" sub="Manage a roster and submit to castings" selected={kind === 'agency'} onPress={() => setKind('agency')} />
          <RadioCard title="I’m hiring for a company" sub="Brands, production houses and ad agencies" selected={kind === 'company'} onPress={() => setKind('company')} />
        </RadioGroup>
        <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" />
        {kind === 'talent' ? (
          <>
            <Field label="Date of birth" value={dob} onChangeText={setDob} placeholder="YYYY-MM-DD" hint="Only used to check you’re 18+. Castings see your playing age." />
            <View style={{ gap: 8 }}>
              <Label>What you do</Label>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {WORK.map(([v, l]) => <Chip key={v} label={l} active={work.includes(v)} onPress={() => setWork(toggle(work, v))} />)}
              </View>
            </View>
            <View style={{ gap: 8 }}>
              <Label>Languages</Label>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {LANGS.map((l) => <Chip key={l} label={l} active={langs.includes(l)} onPress={() => setLangs(toggle(langs, l))} />)}
              </View>
            </View>
            <Field label="Where you’re based" value={region} onChangeText={setRegion} placeholder="e.g. Tampines" />
          </>
        ) : (
          <>
            <Field label={kind === 'agency' ? 'Agency name' : 'Company name'} value={orgName} onChangeText={setOrgName} />
            <Field label="UEN" value={uen} onChangeText={setUen} autoCapitalize="characters" placeholder="e.g. 201912345K"
              hint="We check this against ACRA. You can look around now; posting and messaging open once you’re verified, usually within one working day." />
          </>
        )}
        <View style={{ gap: 6 }}>
          <CheckRow checked={agreed} onToggle={() => setAgreed(!agreed)}
            label={kind === 'talent' ? 'I’m 18 or over and I agree to the terms of service' : 'I agree to the terms of service for my organisation'}
            sub="and I’ve read how talented uses my data in the privacy notice." />
          <Small>
            Read the <LegalLink page="terms">terms</LegalLink>, the <LegalLink page="privacy">privacy notice</LegalLink> and
            the <LegalLink page="guidelines">community guidelines</LegalLink>.
          </Small>
        </View>
        <ErrorText>{error}</ErrorText>
      </View>
    </Screen>
  );
}
