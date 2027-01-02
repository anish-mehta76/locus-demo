import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { TAG, tagOf } from '@/config/tags';
import { eventWord } from '@/logic/games';
import type { Stop } from '@/logic/itinerary';
import type { Place } from '@/types';
import { Bike } from '@/ui/icons';
import { useFull } from '@/ui/full-screen';
import { useLayout } from '@/ui/theme';
import { TAG_ICON } from './shared';

/** What sort of stop it is, in the same color and icon as everywhere else, so a day can be read at a glance. A game counts as a show, wherever it's played. */
export function stopLook(p: Place, stop: Pick<Stop, 'game'> | undefined, dark: boolean) {
  const game = stop?.game && !stop.game.tour, tag = game ? 'live' : tagOf(p), [bg, fg] = TAG[tag][dark ? 'dark' : 'light'];
  return { bg, fg, icon: p.kind === 'bike ride' && !game ? Bike : TAG_ICON[tag], name: game ? { concert: 'Concert', show: 'Show', game: 'Game' }[eventWord(stop!.game!)] : TAG[tag].one };
}

/** Pages like these fill a phone, so the tab bar steps aside while one is in front. Counted, since the next page can open before this one lets go. */
let holding = 0;
export function useOwnScreen() {
  const { wide } = useLayout();
  useFocusEffect(useCallback(() => {
    if (wide) return;
    holding++; useFull.setState({ on: true });
    return () => { holding--; if (!holding) useFull.setState({ on: false }); };
  }, [wide]));
}
