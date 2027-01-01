import { router, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

export type Stage = 'where' | 'say' | 'map' | 'day' | 'swipe';
const WEB = Platform.OS === 'web';
type Trail = { steps: Stage[]; i: number };
/**
 * The steps of planning, on one screen so nothing said is lost. In a browser each one gets a history entry, the same way
 * Explore does it, so Back undoes one step instead of leaving.
 */
export function useStages(first: Stage) {
  const [trail, setTrail] = useState<Trail>({ steps: [first], i: 0 }), front = useIsFocused(), now = useRef(trail), shown = useRef(front), page = useRef<string>(undefined);
  useEffect(() => { now.current = trail; });
  useEffect(() => { shown.current = front; }, [front]);
  useEffect(() => {
    if (!WEB) return;
    const back = (e: PopStateEvent) => {
      const at = e.state as { id?: string; stage?: number } | null;
      if (!shown.current || !page.current || at?.id !== page.current) return;
      setTrail((x) => ({ ...x, i: Math.max(0, Math.min(x.steps.length - 1, at.stage ?? 0)) }));
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  const go = useCallback((to: Stage) => {
    const { steps, i } = now.current;
    if (steps[i] === to) return;
    if (WEB) {
      const at = window.history.state as { id?: string } | null;
      if (at?.id) { page.current = at.id; window.history.pushState({ id: at.id, stage: i + 1 }, ''); }
    }
    setTrail({ steps: [...steps.slice(0, i + 1), to], i: i + 1 });
  }, []);
  /** One step back. From the first one, back to whatever opened this, or to choosing a city. */
  const back = useCallback(() => {
    const { i } = now.current;
    if (i > 0) { if (WEB && page.current && window.history.state?.id === page.current) window.history.back(); else setTrail((x) => ({ ...x, i: i - 1 })); return; }
    if (router.canGoBack()) router.back(); else setTrail({ steps: ['where'], i: 0 });
  }, []);
  return { stage: trail.steps[trail.i], go, back };
}
