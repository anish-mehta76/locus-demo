import { useState } from 'react';
import { Explore } from '@/features/explore';
import { homeCity } from '@/features/shared';
import { useStore } from '@/store';

/** What's close by: Explore, opened on "Near you". */
export default function NearMe() {
  const home = useStore((s) => s.homeHood), [cityId] = useState(() => homeCity(home).id);
  return <Explore start={{ at: 'places', near: true, cityId, want: [] }} pushed />;
}
