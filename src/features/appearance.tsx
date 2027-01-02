import { Button, Muted, Section, Segments, T, Toggle } from '@/ui/kit';
import { PLAIN, useContrast, useLook, useStill, type Look } from '@/ui/look';

/** Changes show right away, all over the app, so this page is its own preview. */
export function Appearance() {
  const look = useLook(), sharp = useContrast(), still = useStill(), set = (x: Partial<Look>) => useLook.setState(x);
  const changed = (Object.keys(PLAIN) as (keyof Look)[]).some((k) => look[k] !== PLAIN[k]);
  return (
    <Section title="Appearance">
      <T v="item">Light or dark</T>
      <Segments label="Light or dark" value={look.scheme} onChange={(scheme) => set({ scheme })} options={[{ id: 'phone', title: 'Automatic' }, { id: 'light', title: 'Light' }, { id: 'dark', title: 'Dark' }]} />
      <T v="item">Text size</T>
      <Segments label="Text size" value={look.text} onChange={(text) => set({ text })} options={[{ id: 'usual', title: 'Standard' }, { id: 'large', title: 'Large' }, { id: 'larger', title: 'Larger' }]} />
      <Toggle title="High contrast" note="Stronger text and clear outlines" on={sharp} onPress={() => set({ contrast: !sharp })} />
      <Toggle title="Bold text" note="Heavier letters everywhere" on={look.bold} onPress={() => set({ bold: !look.bold })} />
      <Toggle title="Reduce motion" note="Less sliding, zooming and bouncing" on={still} onPress={() => set({ still: !still })} />
      <Muted>These apply to this device only. Until you change something here, Locus follows your device’s own settings.</Muted>
      {changed && <Button kind="quiet" title="Go back to my device’s settings" onPress={() => useLook.setState(PLAIN, true)} />}
    </Section>
  );
}
