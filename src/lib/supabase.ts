import { createClient } from '@supabase/supabase-js';

// Configure na Vercel (Settings → Environment Variables) e no arquivo .env.local:
//   VITE_SUPABASE_URL=https://<projeto>.supabase.co
//   VITE_SUPABASE_ANON_KEY=<chave anon/publishable>
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = createClient(
  supabaseUrl || 'https://not-configured.supabase.co',
  supabaseAnonKey || 'not-configured',
  { auth: { persistSession: true, autoRefreshToken: true } }
);
