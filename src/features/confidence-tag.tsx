import { View } from 'react-native';
import { LEVEL_LABEL, type Confidence } from '@/logic/confidence';
import { T } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

/** Whether a pick is backed by what someone has told us, or a guess. Shows nothing when a day ignores taste. */
export function ConfidenceTag({ c }: { c: Confidence | null }) {
  const t = useTheme();
  if (!c) return null;
  const [bg, fg] = c.level === 'strong' ? [t.c.great, t.c.onGreat] : c.level === 'fair' ? [t.c.surface, t.c.ink] : ['transparent', t.c.muted];
  return <View accessible accessibilityLabel={`${LEVEL_LABEL[c.level]}. ${c.why}`} style={{ alignSelf: 'center', borderRadius: t.pill, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: bg, borderWidth: 1, borderColor: c.level === 'guess' ? t.c.line : bg }}><T v="small" bold lines={1} color={fg} style={{ fontSize: 12, lineHeight: 17 }}>{LEVEL_LABEL[c.level]}</T></View>;
}
