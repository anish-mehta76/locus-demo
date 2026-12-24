import { BRAND } from '@/config/brand';
import { Page, T } from '@/ui/kit';

export default function Terms() {
  return (
    <Page back>
      <T v="title">Terms</T>
      <T>PLACEHOLDER. This page needs real text before {BRAND.name} goes to the App Store.</T>
      <T>To complete: [legal entity name], [contact email], [governing law], [data collected and why], [how long it is kept], [how to delete it], [effective date].</T>
      <T>Map data: © OpenStreetMap contributors and the Overture Maps Foundation. Landmarks: Wikidata. State, town and neighborhood shapes: US Census Bureau and NYC Open Data. World map: Natural Earth.</T>
      <T>In this demo your picks and rankings stay in this browser or phone. The web version downloads place lists by state, so its host can see which states you open.</T>
    </Page>
  );
}
