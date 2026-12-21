import { useState } from 'react';
import { Switch, View } from 'react-native';
import { router } from 'expo-router';
import { contactDetailsIn } from '@talented/core';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { LANGS, toggle, WORK } from '@/lib/options';
import type { Photo } from '@/lib/types';
import { Button, Chip, Field, H3, Label, Loading, Row, Screen, Small, TopBar } from '@/ui/kit';
import { PhotoManager } from '@/ui/photos';
import { colors } from '@/ui/theme';

/** Talent profile editing (B10): photos and everything on the comp card. */
export default function ProfileEdit() {
  const { me, refresh } = useAuth();
  const p = me?.profile;
  const [photos, setPhotos] = useState<Photo[]>(me?.photos ?? []);
  const [name, setName] = useState(p?.displayName ?? '');
  const [ageMin, setAgeMin] = useState(String(p?.playingAgeMin ?? ''));
  const [ageMax, setAgeMax] = useState(String(p?.playingAgeMax ?? ''));
  const [height, setHeight] = useState(p?.heightCm ? String(p.heightCm) : '');
  const [langs, setLangs] = useState<string[]>(p?.languages ?? []);
  const [otherLang, setOtherLang] = useState('');
  const [work, setWork] = useState<string[]>(p?.workTypes ?? []);
  const [region, setRegion] = useState(p?.region ?? '');
  const [bio, setBio] = useState(p?.bio ?? '');
  const [open, setOpen] = useState(!!p?.openToRepresentation);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!p) return <Loading />;

  const min = Number(ageMin);
  const max = Number(ageMax);
  const h = height.trim() ? Number(height) : null;
  const bioProblem = bio.trim() ? contactDetailsIn(bio) : null;
  const problems = {
    name: name.trim().length < 2 ? 'Add your name' : undefined,
    age: !Number.isInteger(min) || !Number.isInteger(max) || min < 16 || max > 80 ? 'Use ages from 16 to 80'
      : min > max ? 'The top of the range can’t be below the bottom'
      : max - min > 15 ? 'Keep the range within 15 years' : undefined,
    height: h !== null && (!Number.isInteger(h) || h < 120 || h > 230) ? 'Height in cm, from 120 to 230' : undefined,
    langs: langs.length === 0 ? 'Pick at least one language' : undefined,
    work: work.length === 0 ? 'Pick at least one kind of work' : undefined,
    region: region.trim().length < 2 ? 'Add the area you’re based in' : undefined,
    bio: bioProblem ? `Your bio can’t include ${bioProblem}. People contact you through talented.` : bio.length > 600 ? 'Keep it under 600 characters' : undefined,
  };
  const ok = Object.values(problems).every((v) => !v);

  const addLang = () => {
    const l = otherLang.trim();
    if (l.length >= 2 && !langs.some((x) => x.toLowerCase() === l.toLowerCase())) setLangs([...langs, l]);
    setOtherLang('');
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await api('/me/talent/profile', {
        method: 'PATCH',
        body: { displayName: name.trim(), playingAgeMin: min, playingAgeMax: max, heightCm: h, languages: langs, workTypes: work, region: region.trim(), bio: bio.trim() || null, openToRepresentation: open },
      });
      await refresh();
      router.back();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Couldn’t save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const onPhotos = async (next: Photo[]) => { setPhotos(next); await refresh(); };

  return (
    <Screen footer={
      <View style={{ gap: 8 }}>
        {error ? <Small style={{ color: colors.coral700 }}>{error}</Small> : null}
        <Button title="Save profile" onPress={save} disabled={!ok} busy={saving} />
      </View>
    }>
      <TopBar title="Edit profile" onClose />
      <View style={{ gap: 22, paddingTop: 8 }}>
        <View style={{ gap: 10 }}>
          <Label>Photos</Label>
          <PhotoManager photos={photos} onChange={onPhotos} />
        </View>

        <Field label="Name on your profile" value={name} onChangeText={setName} error={problems.name} autoComplete="name" />

        <View style={{ gap: 6 }}>
          <Row gap={12}>
            <Field label="Playing age from" value={ageMin} onChangeText={setAgeMin} keyboardType="number-pad" style={{ flex: 1 }} />
            <Field label="to" value={ageMax} onChangeText={setAgeMax} keyboardType="number-pad" style={{ flex: 1 }} />
          </Row>
          {problems.age ? <Small style={{ color: colors.coral700 }}>{problems.age}</Small> : <Small>The ages you can believably play on screen.</Small>}
        </View>

        <Field label="Height (cm)" value={height} onChangeText={setHeight} keyboardType="number-pad" placeholder="Optional" error={problems.height} />

        <View style={{ gap: 8 }}>
          <Label>Languages</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[...new Set([...LANGS, ...langs])].map((l) => <Chip key={l} label={l} active={langs.includes(l)} onPress={() => setLangs(toggle(langs, l))} />)}
          </View>
          <Row gap={8}>
            <Field label="Another language" value={otherLang} onChangeText={setOtherLang} onSubmitEditing={addLang} style={{ flex: 1 }} />
            <Button small kind="outline" title="Add" onPress={addLang} disabled={otherLang.trim().length < 2} style={{ alignSelf: 'flex-end' }} />
          </Row>
          {problems.langs ? <Small style={{ color: colors.coral700 }}>{problems.langs}</Small> : null}
        </View>

        <View style={{ gap: 8 }}>
          <Label>Work you do</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {WORK.map(([v, l]) => <Chip key={v} label={l} active={work.includes(v)} onPress={() => setWork(toggle(work, v))} />)}
          </View>
          {problems.work ? <Small style={{ color: colors.coral700 }}>{problems.work}</Small> : null}
        </View>

        <Field label="Where you’re based" value={region} onChangeText={setRegion} placeholder="e.g. Tampines" hint="An area, never your address." error={problems.region} />

        <Field label="About you" value={bio} onChangeText={setBio} multiline maxLength={600} style={{ minHeight: 110, textAlignVertical: 'top' }}
          hint={`${bio.length}/600 · No phone numbers, emails, links or handles.`} error={problems.bio} />

        {me?.representation ? null : (
          <Row gap={12} style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <H3>Open to representation</H3>
              <Small>{open ? 'Verified agencies can find you in Scout.' : 'Off: agencies can’t find you in Scout.'}</Small>
            </View>
            <Switch value={open} onValueChange={setOpen} trackColor={{ true: colors.primary, false: colors.line }} accessibilityLabel="Open to representation" />
          </Row>
        )}
      </View>
    </Screen>
  );
}
