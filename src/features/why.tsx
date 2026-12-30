import { useMemo } from 'react';
import { place } from '@/data';
import type { DayOptions, Plan } from '@/logic/itinerary';
import type { ScoreInput } from '@/logic/score';
import { dayIntro, whyStops, type Why } from '@/logic/why';
import { Muted, T } from '@/ui/kit';

/** The reasons for a day, in the order of its stops. */
export function useWhy(plan: Plan, options?: DayOptions, score?: ScoreInput): Why[] | undefined {
  return useMemo(() => (options ? whyStops(plan, place, options, score) : undefined), [plan, options, score]);
}
/** Why this place, here in the day. */
export const WhyStop = ({ why }: { why: Why }) => <Muted>{why.why}</Muted>;
export function DayIntro({ plan, options }: { plan: Plan; options: DayOptions }) {
  const text = useMemo(() => dayIntro(plan, place, options), [plan, options]);
  return text ? <T>{text}</T> : null;
}
