import type { Live } from '../../supabase/functions/google-details/details';
import { supabase } from './account';

/** `sample` marks the made-up answers the local demo gives when it has no Google key. */
export type Answer = Live & { sample?: boolean };
/** Google's terms don't allow keeping what comes back, so ask each time and never save it. */
export async function liveDetails(placeId: string): Promise<Answer> {
  const { data, error } = await supabase!.functions.invoke('google-details', { body: { placeId } });
  if (error) throw error;
  return data as Answer;
}
