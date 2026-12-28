import { Redirect } from 'expo-router';

// Older bookmarks now open the same planner as every other activity.
export default function Walks() {
  return <Redirect href="/plan" />;
}
