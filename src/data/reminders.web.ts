import { calendarFile } from '@/logic/live-day';
import type { Trip } from '@/store';
import type { Place } from '@/types';

/** A browser can't remind anyone once its tab is closed, so the website hands the day to their calendar, which can. */
export const CAN_REMIND = false;
export const askToRemind = async () => false;
export const syncReminders = (_trips: Trip[], _placeOf: (id: string) => Place | undefined) => {};
export const onReminder = (_open: (tripId: string) => void) => () => {};
export function addToCalendar(trip: Trip, placeOf: (id: string) => Place | undefined) {
  const text = calendarFile(trip, placeOf);
  if (!text) return;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' })), a = document.createElement('a');
  a.href = url; a.download = `${trip.title.replace(/[^\p{L}\p{N} ]/gu, '').trim() || 'day'}.ics`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
