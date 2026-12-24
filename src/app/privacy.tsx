import { BRAND } from '@/config/brand';
import { Page, T } from '@/ui/kit';

export default function Privacy() {
  return (
    <Page back>
      <T v="title">Privacy</T>
      <T>PLACEHOLDER. This page needs real text before {BRAND.name} goes to the App Store.</T>
      <T>To complete: [legal entity name], [contact email], [governing law], [data collected and why], [how long it is kept], [how to delete it], [effective date].</T>
      <T>In this demo nothing leaves your device. Your picks are kept in this browser or phone only.</T>
    </Page>
  );
}
