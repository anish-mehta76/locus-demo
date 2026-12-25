import { useEffect, useState } from 'react';
/** Runs slow jobs one at a time with a breath between, so results appear as they're ready and the page never freezes. */
export function useTrickle<X>(jobs: ((earlier: X[]) => X | null)[] | null) {
  const [state, setState] = useState<{ jobs: typeof jobs; out: X[]; done: boolean }>({ jobs: null, out: [], done: false });
  useEffect(() => {
    if (!jobs) return;
    let id: ReturnType<typeof setTimeout>, i = 0, out: X[] = [];
    const step = () => {
      const got = i < jobs.length ? jobs[i](out) : null;
      i++;
      if (got) out = [...out, got];
      const done = i >= jobs.length;
      setState({ jobs, out, done });
      if (!done) id = setTimeout(step, 30);
    };
    id = setTimeout(step, 30);
    return () => clearTimeout(id);
  }, [jobs]);
  return state.jobs === jobs && jobs ? { out: state.out, done: state.done } : { out: [], done: false };
}
