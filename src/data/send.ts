import { Platform, Share } from 'react-native';

type Web = { navigator?: { share?: (d: { text?: string; url?: string }) => Promise<void>; clipboard?: { writeText: (t: string) => Promise<void> } }; matchMedia?: (q: string) => { matches: boolean } };
const web = () => globalThis as unknown as Web;
export type Message = { text?: string; url?: string };
/** The whole message in one piece, for pasting. */
export const whole = (m: Message) => [m.text, m.url].filter(Boolean).join('\n');
/** Whether sending opens the phone's own popup (Messages, Instagram and so on). A computer copies instead, and so does a phone browser without the popup. */
export const hasPopup = () => Platform.OS !== 'web' || (typeof web().navigator?.share === 'function' && !!web().matchMedia?.('(pointer: coarse)').matches);

/** Send through the phone's popup, or copy. The link goes separately where it can, because some apps only take a link. */
export async function send(m: Message): Promise<'popup' | 'copied' | 'failed'> {
  try {
    if (Platform.OS === 'ios' && m.url) { await Share.share({ message: m.text, url: m.url }); return 'popup'; }
    if (Platform.OS !== 'web') { await Share.share({ message: whole(m) }); return 'popup'; }
    if (hasPopup()) {
      try { await web().navigator!.share!(m); return 'popup'; }
      catch (e) {
        // Closed without sending, or tapped twice while it was open: neither is a reason to copy.
        if (['AbortError', 'InvalidStateError'].includes((e as Error)?.name)) return 'popup';
      }
    }
    await web().navigator!.clipboard!.writeText(whole(m)); return 'copied';
  } catch { return 'failed'; }
}
