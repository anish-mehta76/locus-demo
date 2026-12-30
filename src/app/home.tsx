import { Redirect } from 'expo-router';

/** Home became the feed and the You page. Old links still land somewhere. */
export default function Home() { return <Redirect href="/feed" />; }
