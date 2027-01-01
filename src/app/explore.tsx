import { useState } from 'react';
import { Explore } from '@/features/explore';
import { homeCity } from '@/features/shared';
import { opening } from '@/logic/explore';
import { useStore } from '@/store';

export default function ExploreTab() {
  const home = useStore((s) => s.homeHood), [start] = useState(() => opening(homeCity(home).id));
  return <Explore start={start} locate />;
}
