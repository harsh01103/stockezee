import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

const isValidUrl = (url: string) => {
    try {
        new URL(url);
        return true;
    } catch {
        return false;
    }
};

let supabase: SupabaseClient;

/** True when real Supabase credentials are present: email sign-up/verification uses Supabase Auth. */
export const isSupabaseConfigured = isValidUrl(supabaseUrl) && !!supabaseAnonKey && !supabaseAnonKey.includes('YOUR_') && !supabaseUrl.includes('YOUR-PROJECT');

if (isSupabaseConfigured) {
    supabase = createClient(supabaseUrl, supabaseAnonKey);
} else {
    console.warn('Supabase URL or Anon Key is missing/invalid. Using the local auth fallback (no emails are sent).');
    // Create a dummy client that won't crash the app
    supabase = createClient('https://placeholder.supabase.co', 'placeholder-key');
}

export { supabase };
