import { createHmac } from 'node:crypto';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user || !(await db.rpc('is_verified', { profile_id: user.id })).data)
    return new Response(null, { status: 403 });
  const urls = process.env.VERO_TURN_URLS?.split(',').map(s => s.trim()).filter(Boolean);
  const secret = process.env.VERO_TURN_SECRET;
  const iceServers: RTCIceServer[] = [];
  if (process.env.VERO_STUN_URL) iceServers.push({ urls: process.env.VERO_STUN_URL });
  if (urls?.length && secret) {
    const username = Math.floor(Date.now() / 1000 + 3600) + ':' + user.id;
    iceServers.push({ urls, username, credential: createHmac('sha1', secret).update(username).digest('base64') });
  }
  return Response.json({ iceServers }, { headers: { 'Cache-Control': 'private, no-store' } });
}
