import { router, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { Platform } from 'react-native';
import { move, opening, type Step } from '@/logic/explore';

const WEB = Platform.OS === 'web';
/**
 * The steps taken through Explore. They all happen on one screen, so the map never reloads. In a browser each one also
 * gets a history entry, so its Back button takes off one step instead of leaving. The entries share the page's address and
 * the router's own id for it, which the router reads as "still here".
 */
export function useTrail(first: Step, /** This screen was opened from another one, so there may be somewhere to go back to. */ pushed: boolean) {
  const [trail, send] = useReducer(move, { steps: [first], i: 0 }), front = useIsFocused(), now = useRef(trail), shown = useRef(front), page = useRef<string>(undefined);
  useEffect(() => { now.current = trail; });
  useEffect(() => { shown.current = front; }, [front]);
  useEffect(() => {
    if (!WEB) return;
    const back = (e: PopStateEvent) => {
      const at = e.state as { id?: string; step?: number } | null;
      if (!shown.current || !page.current || at?.id !== page.current) return;
      send({ do: 'to', i: at.step ?? now.current.i - 1 });
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  const go = useCallback((step: Step) => {
    if (WEB) {
      const at = window.history.state as { id?: string } | null;
      if (at?.id) { page.current = at.id; window.history.pushState({ id: at.id, step: now.current.i + 1 }, ''); }
    }
    send({ do: 'go', step });
  }, []);
  const swap = useCallback((step: Step) => send({ do: 'swap', step }), []);
  const back = useCallback(() => {
    const { steps, i } = now.current;
    if (i > 0) { if (WEB && page.current && window.history.state?.id === page.current) window.history.back(); else send({ do: 'to', i: i - 1 }); return; }
    if (pushed && router.canGoBack()) router.back(); else send({ do: 'reset', step: opening(steps[0].cityId, steps[0].borough) });
  }, [pushed]);
  return { trail, step: trail.steps[trail.i], go, swap, back, /** There's something behind this step. */ behind: (s: Step) => trail.steps.indexOf(s) > 0 || (pushed && router.canGoBack()) };
}
