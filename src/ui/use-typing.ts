import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/** Whether a phone's keyboard is up, covering half the screen. A browser moves the page out of its way by itself. */
export function useTyping() {
  const [up, setUp] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    // iOS says so before it moves, but skips that when the box being typed in is taken away, so every way of closing counts.
    const subs = [
      ...(['keyboardWillShow', 'keyboardDidShow'] as const).map((e) => Keyboard.addListener(e, (x) => setUp(x.endCoordinates.height > 80 /* a hardware keyboard only shows a thin bar */))),
      ...(['keyboardWillHide', 'keyboardDidHide'] as const).map((e) => Keyboard.addListener(e, () => setUp(false))),
    ];
    return () => { for (const s of subs) s.remove(); };
  }, []);
  return up;
}
