import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const EXPORT = /^talented-data-.*\.json$/;

/** Removes exports left behind, for example when the app was closed while sharing. */
export function clearExports() {
  if (Platform.OS === 'web') return;
  for (const f of new Directory(Paths.cache).list()) if (f instanceof File && EXPORT.test(f.name)) f.delete();
}

/** Saves text as a file: a download on web, the share sheet on phones (save to Files, email it, and so on). */
export async function saveTextFile(name: string, text: string, mimeType = 'application/json') {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return;
  }
  clearExports();
  const file = new File(Paths.cache, name);
  file.create();
  file.write(text);
  try {
    await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: 'Your talented data' });
  } finally {
    // It holds everything we know about the person, so no copy stays behind. Android can answer
    // before the other app has read the file, so give it a minute; any older copy goes now.
    setTimeout(() => { if (file.exists) file.delete(); }, Platform.OS === 'ios' ? 0 : 60_000);
  }
}
