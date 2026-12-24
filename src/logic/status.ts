import { STATUS_LEVELS } from '@/config/rules';
export type StatusId = (typeof STATUS_LEVELS)[number]['id'];
export function statusFor(visited: number, total: number) {
  // Whole percents, so 9% is Novice and 10% is Explorer, as shown on screen.
  const share = total ? Math.floor((visited / total) * 100) / 100 : 0;
  let i = 0;
  STATUS_LEVELS.forEach((l, k) => { if (share >= l.min) i = k; });
  const next = STATUS_LEVELS[i + 1];
  let need = 0;
  if (next) while (Math.floor(((visited + need) / total) * 100) / 100 < next.min && visited + need < total) need++;
  return { id: STATUS_LEVELS[i].id, label: STATUS_LEVELS[i].label, level: i, share, next: next?.label, need, visited, total };
}
export const isExpert = (visited: number, total: number) => statusFor(visited, total).level >= 3;
