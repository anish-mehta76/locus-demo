import * as Notifications from 'expo-notifications';
import { remindersFor } from '@/logic/live-day';
import type { Trip } from '@/store';
import type { Place } from '@/types';

/** Reminders are set on the phone itself, so nothing about the day is sent anywhere. iPhone keeps at most 64 waiting for one app. */
export const CAN_REMIND = true;
const OURS = 'day:', MOST = 60;
Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });
/** Asks the first time. After a no, only the phone's settings can change it. */
export async function askToRemind(): Promise<boolean> {
  try { return (await Notifications.getPermissionsAsync()).granted || (await Notifications.requestPermissionsAsync()).granted; } catch { return false; }
}
let line: Promise<unknown> = Promise.resolve(), last = '';
/** Makes what's waiting on the phone match the days that asked for it, however they've changed since. */
export function syncReminders(trips: Trip[], placeOf: (id: string) => Place | undefined) {
  const next = trips.filter((t) => t.remind).flatMap((t) => remindersFor(t, placeOf).map((r) => ({ ...r, trip: t.id }))).sort((a, b) => a.at - b.at).slice(0, MOST), key = JSON.stringify(next);
  if (key === last) return;
  last = key;
  line = line.then(async () => {
    for (const x of await Notifications.getAllScheduledNotificationsAsync()) if (x.identifier.startsWith(OURS)) await Notifications.cancelScheduledNotificationAsync(x.identifier);
    if (!next.length || !(await Notifications.getPermissionsAsync()).granted) return;
    for (const r of next) await Notifications.scheduleNotificationAsync({ identifier: OURS + r.key, content: { title: r.title, body: r.body, sound: true, data: { trip: r.trip } }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(r.at) } });
  }).catch(() => { last = ''; });
}
/** Runs when someone taps a reminder, including the one that opened the app. */
export function onReminder(open: (tripId: string) => void): () => void {
  const go = (r: Notifications.NotificationResponse | null) => { const id = r?.notification.request.content.data?.trip; if (typeof id === 'string') { open(id); Notifications.clearLastNotificationResponse(); } };
  try { go(Notifications.getLastNotificationResponse()); } catch { /* nothing opened it */ }
  const on = Notifications.addNotificationResponseReceivedListener(go);
  return () => on.remove();
}
export const addToCalendar = (_trip: Trip, _placeOf: (id: string) => Place | undefined) => {};
