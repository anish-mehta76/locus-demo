import { useLocalSearchParams } from 'expo-router';
import { city } from '@/data';
import { Explore } from '@/features/explore';

/** A link to a neighborhood opens Explore on its one line, with the map already there. */
export default function HoodPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Explore key={id} start={{ at: 'hood', hoodId: id, cityId: city(id.split(':')[0]).id, want: [] }} pushed />;
}
