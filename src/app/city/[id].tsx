import { useLocalSearchParams } from 'expo-router';
import { city } from '@/data';
import { Explore } from '@/features/explore';
import { opening } from '@/logic/explore';

/** A link to a city, or to a borough of one, opens Explore there. */
export default function CityPage() {
  const { id, borough } = useLocalSearchParams<{ id: string; borough?: string }>(), c = city(id);
  return <Explore key={c.id + (borough ?? '')} start={opening(c.id, borough)} pushed />;
}
