/**
 * Small extras that open as friends join. Everything else in the app is open to everyone, and nothing that already was may
 * ever move in here. `at` is how many friends it takes.
 */
export const EXTRAS = [
  { id: 'ring', at: 1, title: 'Picture ring', line: 'A ring of color around your profile picture.' },
  { id: 'year', at: 3, title: 'Year recap', line: 'Your whole year of places on one page.' },
  { id: 'banner', at: 6, title: 'Profile banner', line: 'A drawn banner across the top of your profile.' },
] as const;
export type ExtraId = (typeof EXTRAS)[number]['id'];
export const extra = (id: ExtraId) => EXTRAS.find((x) => x.id === id)!;
export const isOpen = (id: ExtraId, friends: number) => friends >= extra(id).at;
export const friendsWord = (n: number) => `${n} ${n === 1 ? 'friend' : 'friends'}`;
/** "Opens at 6 friends. You have 5, so 1 to go." */
export const toGo = (id: ExtraId, friends: number) => { const { at } = extra(id); return `Opens at ${friendsWord(at)}. ${friends ? `You have ${friends}, so ${at - friends} to go.` : 'You don’t have any here yet.'}`; };

/** Saved by id, so never rename one. The first color of a ring with several is only for its name. */
export const RINGS = [
  { id: 'lime', title: 'Lime', colors: ['#B8E64A'] }, { id: 'coral', title: 'Coral', colors: ['#FF5A36'] }, { id: 'sky', title: 'Sky', colors: ['#4FB4D8'] },
  { id: 'plum', title: 'Plum', colors: ['#8E6BE0'] }, { id: 'sun', title: 'Sun', colors: ['#FFB931'] }, { id: 'party', title: 'Party', colors: ['#FF5A36', '#FFCB57', '#3FAE73', '#4FB4D8', '#8E6BE0'] },
] as const;
export const BANNERS = [
  { id: 'hills', title: 'Hills' }, { id: 'dusk', title: 'City at dusk' }, { id: 'harbor', title: 'Harbor' }, { id: 'garden', title: 'Garden' }, { id: 'map', title: 'Map' }, { id: 'party', title: 'Confetti' },
] as const;
export type RingId = (typeof RINGS)[number]['id'];
export type BannerId = (typeof BANNERS)[number]['id'];
/** What's saved can be from another version, or from before there was anything to save. */
export const readRing = (id: unknown) => RINGS.find((r) => r.id === id);
export const readBanner = (id: unknown) => BANNERS.find((b) => b.id === id);
