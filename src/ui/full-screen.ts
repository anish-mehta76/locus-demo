import { useEffect } from 'react';
import { create } from 'zustand';
/** While something fills the screen, the tab bar steps aside. */
export const useFull = create<{ on: boolean }>(() => ({ on: false }));
export function useFullScreen() {
  useEffect(() => { useFull.setState({ on: true }); return () => useFull.setState({ on: false }); }, []);
}
