import { createServerClient } from '@supabase/ssr';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { Database } from '@/types/database.types';

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options?: any }[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        },
      },
    }
  );
}

// Service role client (admin operations)
export function createServiceClient() {
  const staging = process.env.NEXT_PUBLIC_VERO_DEPLOY_CHANNEL === 'staging';
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = staging ? process.env.VERO_STAGING_SERVICE_ROLE_KEY : process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (staging && url !== 'https://niyratbbfustnustjaqn.supabase.co') throw new Error('Unexpected staging database');
  if (!key) throw new Error('Server database key is not configured');
  return createSupabaseClient<Database>(
    url,
    key,
    {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    }
  );
}
