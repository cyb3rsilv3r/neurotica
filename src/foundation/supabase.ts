// The browser only ever holds the PUBLISHABLE key. Privileged work
// (service role) happens in Edge Functions and Postgres functions.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

if (key && /service_role|sb_secret_/.test(key)) {
  // Refuse to run with a privileged key in the browser.
  throw new Error('A secret/service-role key was supplied to the frontend. Use the publishable key.');
}

export const supabase: SupabaseClient | null = url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;
export const backendConfigured = !!supabase;
