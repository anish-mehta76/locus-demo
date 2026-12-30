/** Google lists the week from Monday; ours starts on Sunday. */
export const onDay = (week: string[], weekday: number): string | undefined => (week.length === 7 ? week[(weekday + 6) % 7] : undefined);
