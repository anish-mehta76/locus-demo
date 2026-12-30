import { useState } from 'react';
import { FeedList, ShareCard } from '@/features/feed';
import { FILTERS, type Filter } from '@/logic/feed';
import { Chip, Col, Muted, Page, Row, T } from '@/ui/kit';

/** Places friends have been, ranked, saved and written about. Only what each of them chose to share. */
export default function Feed() {
  const [filter, setFilter] = useState<Filter>('all');
  return (
    <Page back max={760}>
      <Col gap={2}><T v="title">Friends’ activity</T><Muted>From friends who choose to share it.</Muted></Col>
      <ShareCard />
      <Row wrap>{FILTERS.map((f) => <Chip key={f.id} title={f.title} on={filter === f.id} onPress={() => setFilter(f.id)} />)}</Row>
      <FeedList filter={filter} />
    </Page>
  );
}
