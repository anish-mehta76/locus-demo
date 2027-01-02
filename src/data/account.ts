import { createClient } from '@supabase/supabase-js';
import { storage } from '@/store/storage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL, key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
/** Null when no project is set up. The app then works as before, saving on the device only. */
export const supabase = url && key ? createClient(url, key, { auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }) : null;
export const ACCOUNTS = !!supabase;
/** The public website is built with this off. Whoever builds the app, the server still answers only the people it lists. */
export const GOOGLE = ACCOUNTS && process.env.EXPO_PUBLIC_GOOGLE !== 'off';
/** Concerts and shows in plans. Off unless it's switched on, since the server needs a Ticketmaster key first. */
export const EVENTS = ACCOUNTS && process.env.EXPO_PUBLIC_EVENTS === 'on';

export type Remote<D> = { rev: number; /** How often this account has started over. */ resets?: number; username: string; onboarded: boolean; data: D };
/** Another device saved since this one last looked. */
export class Stale extends Error {}
export async function call<T>(fn: string, args?: object): Promise<T> {
  const { data, error } = await supabase!.rpc(fn, args);
  if (error?.code === 'PT409') throw new Stale();
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}
