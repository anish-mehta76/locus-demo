import { router } from 'expo-router';
import { View } from 'react-native';
import { Nearby } from '@/features/nearby';
import { Button, Page } from '@/ui/kit';

/** What's close by, on its own page. */
export default function NearMe() {
  return <Page back><Nearby /><View style={{ alignItems: 'flex-start' }}><Button kind="quiet" title="Look around by city" onPress={() => router.replace('/explore')} /></View></Page>;
}
