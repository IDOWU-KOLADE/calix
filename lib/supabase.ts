import { createClient, SupabaseClient } from '@supabase/supabase-js';
// Only the public URL and the public (anon / publishable) key belong here. They are designed to be public; Row Level Security protects the data.
// NEVER put a service_role / secret key in this project.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const configured = Boolean(url && key);
export const supabase: SupabaseClient | null = configured ? createClient(url!, key!) : null;
