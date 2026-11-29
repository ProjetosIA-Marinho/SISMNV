import { createClient } from '@supabase/supabase-js';

// Projeto Supabase "SISMNV" (organização MNV). A chave abaixo é a anon/pública:
// ela fica visível no site de qualquer forma; quem protege os dados são as regras (RLS)
// do arquivo supabase/migrations/0001_finance_store.sql. Nunca coloque aqui a service_role.
// Pode ser sobrescrito por VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY (.env.local ou Vercel).
const DEFAULT_URL = 'https://ueywhesxjcvjzfnjjgwf.supabase.co';
const DEFAULT_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVleXdoZXN4amN2anpmbmpqZ3dmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5NTQyMTAsImV4cCI6MjExMTUzMDIxMH0.a9f57LAMa7BMrpm662Mr2JEYjYwRLdE6PuUqbLgnhA0';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || DEFAULT_URL;
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || DEFAULT_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: true, autoRefreshToken: true },
});
