import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { Button, ErrorText, Field, H2, RadioCard, RadioGroup, Small } from '@/ui/kit';
import { colors } from '@/ui/theme';

export type ReportSubject = { type: 'user' | 'message' | 'casting'; id: string; label: string };

const REASONS: Array<{ value: string; title: string; sub: string }> = [
  { value: 'asks_for_money', title: 'Asks me to pay', sub: 'Fees for portfolios, workshops, registration or “deposits”' },
  { value: 'scam', title: 'Scam or fake casting', sub: 'Too good to be true, or moving me off talented' },
  { value: 'harassment', title: 'Harassment', sub: 'Unwanted, threatening or abusive messages' },
  { value: 'inappropriate', title: 'Inappropriate', sub: 'Sexual, nudity requests, or anything that made me uncomfortable' },
  { value: 'fake', title: 'Pretending to be someone else', sub: 'Not the company or agency it says it is' },
  { value: 'other', title: 'Something else', sub: 'Tell us below' },
];

/** Report sheet (F12). Reports go to the talented team, never to the person reported. */
export function ReportSheet({ subject, onClose }: { subject: ReportSubject | null; onClose(): void }) {
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const send = useMutation({
    mutationFn: () => api<{ message: string }>('/reports', { body: { subjectType: subject!.type, subjectId: subject!.id, reason, note: note.trim() || undefined } }),
  });
  const close = () => { setReason(null); setNote(''); send.reset(); onClose(); };
  return (
    <Modal visible={!!subject} animationType="slide" presentationStyle="pageSheet" onRequestClose={close} transparent={false}>
      <ScrollView style={{ backgroundColor: colors.paper }} contentContainerStyle={{ padding: 20, gap: 12 }}>
        {send.isSuccess ? (
          <>
            <H2>Thanks for telling us</H2>
            <Small>{send.data.message} The person you reported isn’t told who reported them.</Small>
            <Small>If you’re in danger, call 999.</Small>
            <Button title="Done" onPress={close} />
          </>
        ) : (
          <>
            <H2>Report {subject?.label}</H2>
            <Small>Only the talented team sees this.</Small>
            <RadioGroup label="Reason" style={{ gap: 12 }}>
              {REASONS.map((r) => <RadioCard key={r.value} title={r.title} sub={r.sub} selected={reason === r.value} onPress={() => setReason(r.value)} />)}
            </RadioGroup>
            <Field label="Anything else we should know? (optional)" value={note} onChangeText={setNote} multiline maxLength={1000} />
            {send.error ? <ErrorText>{send.error instanceof ApiError ? send.error.message : 'Couldn’t send. Try again.'}</ErrorText> : null}
            <Button title="Send report" disabled={!reason || (reason === 'other' && !note.trim())} busy={send.isPending} onPress={() => send.mutate()} />
            <Button kind="ghost" title="Cancel" onPress={close} />
          </>
        )}
      </ScrollView>
    </Modal>
  );
}

/** A small menu of actions shown from a "more" button. */
export function ActionMenu({ open, onClose, actions }: { open: boolean; onClose(): void; actions: Array<{ label: string; onPress(): void; destructive?: boolean }> }) {
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      {/* The dimmed background is beside the menu, not around it: a screen reader treats everything inside a button as one button. */}
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(23,19,42,0.35)' }]} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu" />
        <View accessibilityViewIsModal style={{ backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 12, paddingBottom: 32, gap: 4 }}>
          {actions.map((a) => (
            <Pressable key={a.label} onPress={() => { onClose(); a.onPress(); }} accessibilityRole="button"
              style={({ pressed }) => ({ minHeight: 52, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12, backgroundColor: pressed ? colors.paper : 'transparent' })}>
              <Small style={{ fontSize: 16, color: a.destructive ? colors.coral700 : colors.ink }}>{a.label}</Small>
            </Pressable>
          ))}
          <Button kind="ghost" title="Cancel" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
