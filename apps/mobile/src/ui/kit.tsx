import { useEffect, useId, type ReactNode } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View,
  type PressableProps, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { router } from 'expo-router';
import { Check, ChevronLeft, CircleAlert, X } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { ApiError } from '@/lib/api';
import { colors, fonts, tones, type } from './theme';

/* ---------- text ---------- */

type TProps = { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number };
export const Display = (p: TProps) => <Text accessibilityRole="header" style={[type.display, p.style]} numberOfLines={p.numberOfLines}>{p.children}</Text>;
export const H1 = (p: TProps) => <Text accessibilityRole="header" style={[type.h1, p.style]} numberOfLines={p.numberOfLines}>{p.children}</Text>;
export const H2 = (p: TProps) => <Text accessibilityRole="header" style={[type.h2, p.style]} numberOfLines={p.numberOfLines}>{p.children}</Text>;
export const H3 = (p: TProps) => <Text accessibilityRole="header" style={[type.h3, p.style]} numberOfLines={p.numberOfLines}>{p.children}</Text>;
export const Body = (p: TProps) => <Text style={[type.body, p.style]} numberOfLines={p.numberOfLines}>{p.children}</Text>;
export const Small = (p: TProps) => <Text style={[type.small, p.style]} numberOfLines={p.numberOfLines}>{p.children}</Text>;
export const Label = (p: TProps) => <Text style={[type.label, p.style]} numberOfLines={p.numberOfLines}>{p.children}</Text>;
/** For numbers in tight grids: grows with the phone's text size, but stops before it breaks the grid. */
export const TIGHT = { maxFontSizeMultiplier: 1.3 } as const;

/** Something went wrong, in words. Read out by screen readers as soon as it appears. */
export function ErrorText({ children }: { children?: ReactNode }) {
  const text = typeof children === 'string' ? children : '';
  // Android and browsers read live regions by themselves; iOS needs telling.
  useEffect(() => { if (text && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text); }, [text]);
  if (!children) return null;
  return (
    <View role="alert" aria-live="assertive" style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
      <CircleAlert size={16} color={colors.coral700} style={{ marginTop: 1 }} />
      <Text style={[type.small, { flex: 1, color: colors.coral700 }]}>{children}</Text>
    </View>
  );
}

export const Fee = (p: TProps) => <Text style={[type.fee, p.style]}>{p.children}</Text>;

/* ---------- layout ---------- */

export function Screen({ children, scroll = true, footer, style, bg = colors.paper }: {
  children: ReactNode; scroll?: boolean; footer?: ReactNode; style?: StyleProp<ViewStyle>; bg?: string;
}) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: bg }} edges={['top']}>
      {scroll ? (
        <ScrollView contentContainerStyle={[{ paddingHorizontal: 20, paddingBottom: 32 }, style]} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, style]}>{children}</View>
      )}
      {footer ? <View style={s.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function TopBar({ title, sub, onClose, right }: { title?: string; sub?: string; onClose?: boolean; right?: ReactNode }) {
  const Icon = onClose ? X : ChevronLeft;
  return (
    <View style={s.topbar}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={8} style={s.iconBtn} accessibilityRole="button" accessibilityLabel={onClose ? 'Close' : 'Back'}>
        <Icon size={24} color={colors.ink} strokeWidth={1.75} />
      </Pressable>
      <View style={{ flex: 1 }}>
        {sub ? <Small numberOfLines={1}>{sub}</Small> : null}
        {title ? <H3 numberOfLines={1}>{title}</H3> : null}
      </View>
      {right}
    </View>
  );
}

export const Divider = ({ style }: { style?: StyleProp<ViewStyle> }) => <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line }, style]} />;

export function Row({ children, gap = 8, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

/* ---------- controls ---------- */

type BtnKind = 'primary' | 'ink' | 'outline' | 'ghost' | 'light';
export function Button({ title, onPress, kind = 'primary', disabled, busy, icon, style, small }: {
  title: string; onPress?: PressableProps['onPress']; kind?: BtnKind; disabled?: boolean; busy?: boolean;
  icon?: ReactNode; style?: StyleProp<ViewStyle>; small?: boolean;
}) {
  const bg = { primary: colors.primary, ink: colors.ink, outline: 'transparent', ghost: 'transparent', light: colors.surface }[kind];
  const fg = { primary: '#FFFFFF', ink: '#FFFFFF', outline: colors.ink, ghost: colors.primary800, light: colors.primary }[kind];
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={title} aria-disabled={!!disabled || !!busy} aria-busy={!!busy} onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [s.btn, small && s.btnSmall, { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.85 : 1 },
        kind === 'outline' && { borderWidth: 1, borderColor: colors.chip }, style]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <>{icon}<Text style={[s.btnText, small && { fontSize: 14 }, { color: fg }]}>{title}</Text></>}
    </Pressable>
  );
}

/**
 * A pill to turn on or off. Pass `one` when picking it replaces the others, and put the
 * set in a RadioGroup. The pill looks 36 high; the area you can tap is 44.
 */
export function Chip({ label, active, onPress, one }: { label: string; active?: boolean; onPress?: () => void; one?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole={one ? 'radio' : 'checkbox'} aria-checked={!!active} style={s.chipArea}>
      <View style={[s.chip, active ? { backgroundColor: colors.ink, borderColor: colors.ink } : null]}>
        <Text style={[s.chipText, active && { color: '#FFF' }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

/** Names a set of choices for screen readers. */
export function RadioGroup({ label, children, style }: { label: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View accessibilityRole="radiogroup" accessibilityLabel={label} style={style}>{children}</View>;
}

export function Segmented<T extends string>({ options, value, onChange }: { options: Array<{ value: NoInfer<T>; label: string }>; value: T; onChange(v: T): void }) {
  return (
    <View style={s.segment} accessibilityRole="tablist">
      {options.map((o) => (
        <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="tab" aria-selected={o.value === value}
          style={[s.segmentItem, o.value === value && s.segmentActive]}>
          <Text numberOfLines={2} style={[s.segmentText, o.value === value && { color: colors.ink }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function CheckRow({ label, sub, checked, onToggle, right, disabled }: { label: string; sub?: string; checked: boolean; onToggle(): void; right?: ReactNode; disabled?: boolean }) {
  return (
    <Pressable onPress={onToggle} disabled={disabled} accessibilityRole="checkbox" aria-checked={checked} aria-disabled={!!disabled} style={[s.checkRow, disabled && { opacity: 0.6 }]}>
      <View style={[s.box, checked && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
        {checked ? <Check size={16} color="#FFF" strokeWidth={3} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Body>{label}</Body>
        {sub ? <Small>{sub}</Small> : null}
      </View>
      {right}
    </Pressable>
  );
}

export function RadioCard({ title, sub, selected, onPress }: { title: string; sub?: string; selected: boolean; onPress(): void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" aria-checked={selected}
      style={[s.radioCard, selected && { borderColor: colors.primary, backgroundColor: colors.primary50 }]}>
      <View style={[s.radio, selected && { borderColor: colors.primary }]}>{selected ? <View style={s.radioDot} /> : null}</View>
      <View style={{ flex: 1 }}>
        <Text style={type.bodyMedium}>{title}</Text>
        {sub ? <Small>{sub}</Small> : null}
      </View>
    </Pressable>
  );
}

export function Field({ label, hint, error, style, ...input }: TextInputProps & { label: string; hint?: string; error?: string }) {
  const noteId = useId();
  // Browsers link the note to the field; phones read it as the field's hint.
  const web = Platform.OS === 'web' ? { 'aria-describedby': error || hint ? noteId : undefined, 'aria-invalid': !!error } : null;
  return (
    <View style={[{ gap: 6 }, style as StyleProp<ViewStyle>]}>
      <Text style={type.bodyMedium} aria-hidden>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} style={[s.input, error ? { borderColor: colors.coral700, borderWidth: 2 } : null]}
        accessibilityLabel={label} accessibilityHint={error ?? hint} {...web} {...input} />
      <View nativeID={noteId}>{error ? <ErrorText>{error}</ErrorText> : hint ? <Small>{hint}</Small> : null}</View>
    </View>
  );
}

/** A switch with its name beside it. The switch carries the name for screen readers. */
export function SwitchRow({ label, sub, value, onChange, disabled }: { label: string; sub?: string; value: boolean; onChange(v: boolean): void; disabled?: boolean }) {
  return (
    <Row gap={12} style={{ justifyContent: 'space-between', minHeight: 44 }}>
      <View style={{ flex: 1 }}>
        <Text style={type.bodyMedium} aria-hidden>{label}</Text>
        {sub ? <Small>{sub}</Small> : null}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} accessibilityLabel={label} accessibilityHint={sub}
        thumbColor="#FFFFFF" trackColor={{ true: colors.primary, false: colors.control }}
        {...(Platform.OS === 'web' ? { activeThumbColor: '#FFFFFF' } : null)} />
    </Row>
  );
}

/* ---------- display ---------- */

export function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Label>{label}</Label>
      <Text style={type.value} numberOfLines={2}>{value}</Text>
    </View>
  );
}

/** Small status pill. Coral is always paired with ink text. */
export function Pill({ text, tone = 'neutral' }: { text: string; tone?: 'neutral' | 'violet' | 'coral' | 'ink' }) {
  const bg = { neutral: colors.segment, violet: colors.primary100, coral: colors.coral, ink: colors.ink }[tone];
  const fg = { neutral: colors.ink, violet: colors.primary800, coral: colors.ink, ink: '#FFF' }[tone];
  return <View style={[s.pill, { backgroundColor: bg }]}><Text style={[s.pillText, { color: fg }]}>{text}</Text></View>;
}

/** The person's headshot (a signed photo link), or a tonal placeholder when there's no photo or the viewer can't see it. */
export function Portrait({ tone = 0, size = 48, radius, style, uri }: { tone?: number; size?: number | { w: number; h: number }; radius?: number; style?: StyleProp<ViewStyle>; uri?: string | null }) {
  const [bg, fg] = tones[tone % tones.length]!;
  const w = typeof size === 'number' ? size : size.w;
  const h = typeof size === 'number' ? size : size.h;
  const frame = [{ width: w, height: h, borderRadius: radius ?? (typeof size === 'number' ? size / 2 : 12), overflow: 'hidden' as const, backgroundColor: bg }, style];
  if (uri) {
    return (
      <View style={frame} accessibilityElementsHidden importantForAccessibility="no">
        <Image source={{ uri }} style={{ width: w, height: h }} resizeMode="cover" />
      </View>
    );
  }
  return (
    <View style={frame} accessibilityElementsHidden importantForAccessibility="no">
      <Svg width={w} height={h} viewBox="0 0 100 100" preserveAspectRatio="xMidYMax slice">
        <Rect x="0" y="0" width="100" height="100" fill={bg} />
        <Circle cx="50" cy="40" r="17" fill={fg} />
        <Path d="M14 100c2-22 17-34 36-34s34 12 36 34z" fill={fg} />
      </Svg>
    </View>
  );
}

export function Loading() {
  return <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={colors.primary} accessibilityLabel="Loading" /></View>;
}

export function ErrorView({ error, retry }: { error: unknown; retry?: () => void }) {
  const offline = error instanceof ApiError && error.code === 'offline';
  return (
    <View role="alert" aria-live="polite" style={{ padding: 24, gap: 12, alignItems: 'flex-start' }}>
      <H3>{offline ? 'You’re offline' : 'That didn’t load'}</H3>
      <Body style={{ color: colors.muted }}>{error instanceof Error ? error.message : 'Something went wrong.'}</Body>
      {retry ? <Button title="Try again" kind="outline" small onPress={retry} /> : null}
    </View>
  );
}

export function Empty({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <View style={{ paddingVertical: 40, gap: 8 }}>
      <H3>{title}</H3>
      <Body style={{ color: colors.muted }}>{body}</Body>
      {action}
    </View>
  );
}

export const s = StyleSheet.create({
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 28, backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, gap: 8 },
  topbar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, minHeight: 52 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  btn: { minHeight: 52, borderRadius: 999, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  btnSmall: { minHeight: 44, paddingHorizontal: 16 },
  btnText: { fontFamily: fonts.bodySemi, fontSize: 16 },
  // Taller than it takes up, so neighbouring rows of pills touch but never overlap.
  chipArea: { minHeight: 44, marginVertical: -4, justifyContent: 'center' },
  chip: { minHeight: 36, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.chip, justifyContent: 'center', backgroundColor: 'transparent' },
  chipText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.ink },
  segment: { flexDirection: 'row', backgroundColor: colors.segment, borderRadius: 999, padding: 3 },
  segmentItem: { flex: 1, minHeight: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segmentActive: { backgroundColor: colors.surface },
  segmentText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.muted },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 8 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, borderColor: colors.control, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  radioCard: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'flex-start' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.control, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary },
  input: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: colors.control, backgroundColor: colors.surface, paddingHorizontal: 14, fontFamily: fonts.body, fontSize: 16, color: colors.ink },
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontFamily: fonts.bodySemi, fontSize: 12 },
});
