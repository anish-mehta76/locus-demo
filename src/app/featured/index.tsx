import { View } from 'react-native';
import { hood } from '@/data';
import { FeaturedCard, useFeatured } from '@/features/feed-lists';
import { Loading } from '@/features/shared';
import { useStore } from '@/store';
import { Col, Muted, Page, T } from '@/ui/kit';
import { useLayout } from '@/ui/theme';

/** Every list made from the map around home. */
export default function AllFeatured() {
  const { lists, ready, failed, retry } = useFeatured(), { tablet } = useLayout(), home = hood(useStore((s) => s.homeHood));
  return (
    <Page back max={860}>
      <Col gap={4}><T v="title">Lists to work through</T><Muted>Made from the map around {home.name}, your home neighborhood.</Muted></Col>
      {!ready ? <Loading name="these lists" failed={failed} retry={retry} /> : lists.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6, rowGap: 12 }}>{lists.map((l, i) => <View key={l.key} style={{ width: tablet ? '33.333%' : '50%', paddingHorizontal: 6 }}><FeaturedCard l={l} i={i} width="100%" lines={3} /></View>)}</View> : <T>There aren’t enough places on the map around here yet to make a list.</T>}
    </Page>
  );
}
