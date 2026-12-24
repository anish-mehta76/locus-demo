import { router } from 'expo-router';
import { Button, Page, T } from '@/ui/kit';

export default function NotFound() {
  return <Page><T v="title">Wrong turn</T><T>There’s nothing at this address.</T><Button title="Take me home" onPress={() => router.replace('/')} /></Page>;
}
