import { useLocalSearchParams } from 'expo-router';
import { city } from '@/data';
import { Explore } from '@/features/explore';
import { opening } from '@/logic/explore';
import { usePageTitle } from '@/ui/page-title';

/** A link to a city, or to a borough of one, opens Explore there. */
export default function CityPage() {
  const { id, borough } = useLocalSearchParams<{ id: string; borough?: string }>(), c = city(id);
  usePageTitle(c.name);
  return <Explore key={c.id + (borough ?? '')} start={opening(c.id, borough)} pushed />;
}
