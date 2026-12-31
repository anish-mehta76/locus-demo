import type { SupabaseClient } from '@supabase/supabase-js';

type Auth = Pick<SupabaseClient['auth'], 'signUp' | 'signInWithPassword' | 'resetPasswordForEmail' | 'resend'>;
/** The calls that sign people in or send them email, in one place. Links in those emails open `page`. */
export const authCalls = (auth: Auth, page: () => string) => ({
  signUp: async (email: string, password: string) => auth.signUp({ email, password, options: { emailRedirectTo: page() } }),
  signIn: async (email: string, password: string) => auth.signInWithPassword({ email, password }),
  reset: async (email: string) => auth.resetPasswordForEmail(email, { redirectTo: page() }),
  resend: async (email: string) => auth.resend({ type: 'signup', email, options: { emailRedirectTo: page() } }),
});
