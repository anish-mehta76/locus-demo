import { Linking } from 'react-native';
import { useState } from 'react';
import { Button, Col, Muted, T } from '@/ui/kit';
import { Stepper } from './day-details';
import { clock, type DayOptions } from '@/logic/itinerary';
import { bookedTour, tourUrl, type Game } from '@/logic/games';
import type { Place } from '@/types';

export function Booking({ venue, day, booking, lost, change }: {
  venue: Place; day: DayOptions; booking?: Game; /** They added a tour that these settings no longer allow. */ lost?: boolean; change: (value?: Game) => void;
}) {
  const [start, setStart] = useState(Math.max(day.start, 600));
  const [minutes, setMinutes] = useState(60);
  const url = tourUrl(venue);
  const tour = url && bookedTour(venue, day, start, minutes);
  if (!url && !booking) return null;
  return <Col gap={8}>
    <T v="item">{venue.name} · {day.date}</T>
    {lost && <Muted>The tour you added doesn’t fit this date and these hours, so only the venue is in your day. Enter it again if your ticket is for another time.</Muted>}
    {booking ? <>
      <Muted>{booking.name} · {clock(booking.start)} to {clock(booking.start + booking.minutes)}</Muted>
      <Button kind="quiet" title="Keep just the venue" onPress={() => change()} />
    </> : <>
      {url && <>
        <Button kind="plain" title="Check official tour times and tickets" onPress={() => Linking.openURL(url)} />
        <Muted>Already booked? Enter the local time on your ticket.</Muted>
        <Stepper label="Tour starts" text={clock(start)} less={start <= 0} more={start >= 1425} onLess={() => setStart(start-15)} onMore={() => setStart(start+15)} />
        <Stepper label="Duration" text={minutes + ' min'} less={minutes <= 15} more={minutes >= 240} onLess={() => setMinutes(minutes-15)} onMore={() => setMinutes(minutes+15)} />
        {tour ? <Button kind="quiet" title="Add my booked tour" onPress={() => change(tour)} /> : <Muted>Choose a future time within your day.</Muted>}
      </>}
    </>}
  </Col>;
}
