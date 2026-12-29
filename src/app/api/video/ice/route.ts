import { createClient } from '@/lib/supabase/server';
import { makeIceConfiguration, validVideoRoom } from '@/lib/video/turn';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };
const failure = (status: number) => new Response(null, { status, headers });

export async function POST(request: Request) {
  const { room } = await request.json().catch(() => ({})) ?? {};
  if (!validVideoRoom(room)) return failure(400);
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return failure(403);
  const { data, error } = await db.rpc('vero_turn_access', { p_room: room });
  if (error || data === 'denied') return failure(403);
  if (data === 'limited') return failure(429);
  if (data !== 'allowed') return failure(503);
  try {
    const staging = process.env.NEXT_PUBLIC_VERO_DEPLOY_CHANNEL === 'staging';
    const turnEnv = staging ? {
      VERO_TURN_PROVIDER: 'cloudflare',
      VERO_CF_TURN_KEY_ID: process.env.VERO_STAGING_CF_TURN_KEY_ID,
      VERO_CF_TURN_KEY_SECRET: process.env.VERO_STAGING_CF_TURN_KEY_SECRET,
      NODE_ENV: process.env.NODE_ENV,
    } : process.env;
    return Response.json(await makeIceConfiguration(turnEnv), { headers });
  } catch {
    // Never return the provider's raw error, key or token to the browser.
    return failure(503);
  }
}
