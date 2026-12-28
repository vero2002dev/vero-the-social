'use server';

import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { connectUser } from '@/lib/supabase/connect-user';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { isUuid } from '@/lib/supabase/identity-verification';

export async function toggleDiscovery(form: FormData) {
  const { db, user } = await connectUser();
  const value = form.get('enabled');
  if (value !== 'yes' && value !== 'no') redirect('/app/connect?result=error');
  const { error } = await db.from('profiles').update({ vero_discoverable: value === 'yes' }).eq('id', user.id).select('id').single();
  redirect(error ? '/app/connect?view=filters&result=error' : '/app/connect?view=filters');
}

export async function saveDiscoverKind(form: FormData) {
  const { user } = await connectUser();
  const kind = form.get('kind');
  if (kind !== 'all' && kind !== 'single' && kind !== 'couple') redirect('/app/connect?view=filters&result=error');
  (await cookies()).set('vero-discover-kind-' + user.id, kind, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/app',
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect('/app/connect');
}

export async function changeConnection(form: FormData) {
  const { user } = await connectUser();
  const target = form.get('target');
  const action = form.get('action');
  if (!isUuid(target) || (action !== 'request' && action !== 'accept' && action !== 'reject')) {
    redirect('/app/connect?result=error');
  }
  const { data, error } = await createServiceClient().rpc('vero_connection_action', {
    p_viewer: user.id, p_target: target, p_action: action,
  });
  redirect(data && !error ? '/app/connect' : '/app/connect?result=error');
}

export async function changeRoom(form: FormData) {
  const { user } = await connectUser();
  const room = form.get('room');
  const action = form.get('action');
  const raw = form.get('text');
  if (typeof room !== 'string' || !/^[1-9]\d{0,18}$/.test(room) || BigInt(room) > BigInt('9223372036854775807') ||
      (action !== 'send' && action !== 'report' && action !== 'block')) redirect('/app/connect?result=error');
  const message = typeof raw === 'string' ? raw.trim() : '';
  if ((action === 'send' && (!message || message.length > 1000)) ||
      (action === 'report' && (!message || message.length > 500))) redirect(`/app/connect/${room}?result=error`);
  const { data, error } = await createServiceClient().rpc('vero_room_action', {
    p_viewer: user.id, p_room: room, p_action: action, p_text: message,
  });
  if (!data || error) redirect(`/app/connect/${room}?result=error`);
  redirect(action === 'send' ? `/app/connect/${room}` : '/app/connect');
}

export async function signOutConnect() {
  const db = await createClient();
  await db.auth.signOut();
  redirect('/auth/login');
}
