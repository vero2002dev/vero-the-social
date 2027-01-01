import 'server-only';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { usesConnectedSchema } from '@/lib/supabase/schema-mode';

export async function connectUser() {
  if (!usesConnectedSchema()) redirect('/app/explore');
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect('/auth/login');
  const { data: verified } = await db.rpc('is_verified', { profile_id: user.id });
  if (!verified) redirect('/verification/required');
  return { db, user };
}

