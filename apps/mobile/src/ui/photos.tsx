import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImagePlus, Star, Trash2, X } from 'lucide-react-native';
import { api, ApiError } from '@/lib/api';
import type { Photo } from '@/lib/types';
import { ErrorText, Small } from './kit';
import { colors, type } from './theme';

/** A row of photo thumbnails; tapping one opens it full size. */
export function PhotoStrip({ photos, height = 120 }: { photos: Photo[]; height?: number }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!photos.length) return null;
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {photos.map((p, i) => (
          <Pressable key={p.id} onPress={() => setOpen(i)} accessibilityRole="imagebutton" accessibilityLabel={`Photo ${i + 1} of ${photos.length}`}>
            <Image source={{ uri: p.thumbUrl }} style={{ width: (height * p.width) / p.height, height, borderRadius: 10, backgroundColor: colors.segment }} />
          </Pressable>
        ))}
      </ScrollView>
      <PhotoViewer photos={photos} index={open} onClose={() => setOpen(null)} />
    </>
  );
}

export function PhotoViewer({ photos, index, onClose }: { photos: Photo[]; index: number | null; onClose(): void }) {
  const { width, height } = useWindowDimensions();
  const p = index === null ? null : photos[index];
  return (
    <Modal visible={!!p} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(10,8,20,0.94)', alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button" accessibilityLabel={index === null ? 'Close photo' : `Photo ${index + 1} of ${photos.length}. Close`}>
        {p ? <Image source={{ uri: p.url }} style={{ width: width - 24, height: height - 120 }} resizeMode="contain" /> : null}
        <View style={{ position: 'absolute', top: 48, right: 20 }}><X color="#fff" size={28} /></View>
      </Pressable>
    </Modal>
  );
}

/** Lets talent add, reorder (make headshot) and delete their photos. */
export function PhotoManager({ photos, onChange, max = 12 }: { photos: Photo[]; onChange(next: Photo[]): void; max?: number }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof ApiError ? e.message : 'Something went wrong. Try again.'); } finally { setBusy(null); }
  };

  const add = () => run('add', async () => {
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], allowsEditing: true, aspect: [4, 5], quality: 0.9, exif: false,
      // iPhone photos are HEIC; ask for a JPEG copy, which the server accepts.
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    if (asset.fileSize && asset.fileSize > 12 * 1024 * 1024) throw new ApiError(400, 'too_big', 'That photo is over 12 MB. Choose a smaller one.');
    const data = await (await fetch(asset.uri)).blob();
    const type = asset.mimeType ?? data.type ?? 'image/jpeg';
    const added = await api<Photo>('/me/photos', { raw: { data, type } });
    onChange([...photos, added]);
  });

  const remove = (p: Photo) => run(p.id, async () => {
    await api(`/me/photos/${p.id}`, { method: 'DELETE' });
    onChange(photos.filter((x) => x.id !== p.id));
  });

  const makeHeadshot = (p: Photo) => run(p.id, async () => {
    onChange(await api<Photo[]>('/me/photos/order', { method: 'PUT', body: { ids: [p.id, ...photos.filter((x) => x.id !== p.id).map((x) => x.id)] } }));
  });

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {photos.map((p, i) => (
          <View key={p.id} style={{ width: 100, gap: 6, opacity: busy === p.id ? 0.4 : 1 }}>
            <Image source={{ uri: p.thumbUrl }} style={{ width: 100, height: 125, borderRadius: 12, backgroundColor: colors.segment }} accessible accessibilityRole="image" accessibilityLabel={i === 0 ? 'Headshot' : `Photo ${i + 1}`} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              {i === 0
                ? <Text style={[type.small, { color: colors.primary800, fontWeight: '600' }]}>Headshot</Text>
                : <IconButton label={`Make photo ${i + 1} the headshot`} onPress={() => makeHeadshot(p)} disabled={!!busy}><Star size={18} color={colors.ink} /></IconButton>}
              <IconButton label={i === 0 ? 'Delete headshot' : `Delete photo ${i + 1}`} onPress={() => remove(p)} disabled={!!busy}><Trash2 size={18} color={colors.ink} /></IconButton>
            </View>
          </View>
        ))}
        {photos.length < max ? (
          <Pressable onPress={add} disabled={!!busy} accessibilityRole="button" accessibilityLabel="Add a photo"
            style={{ width: 100, height: 125, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.chip, alignItems: 'center', justifyContent: 'center', gap: 6, opacity: busy ? 0.5 : 1 }}>
            <ImagePlus size={24} color={colors.primary} />
            <Small>{busy === 'add' ? 'Uploading…' : 'Add photo'}</Small>
          </Pressable>
        ) : null}
      </View>
      <ErrorText>{error}</ErrorText>
      <Small>Up to {max} photos. Agencies and casting teams see them only once they’re verified. We remove location and camera details from every photo.</Small>
    </View>
  );
}

function IconButton({ children, label, onPress, disabled }: { children: React.ReactNode; label: string; onPress(): void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} 
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface }}>
      {children}
    </Pressable>
  );
}
