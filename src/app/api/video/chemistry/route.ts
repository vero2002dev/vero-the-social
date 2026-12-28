import { createClient, createServiceClient } from '@/lib/supabase/server';
import { usesConnectedSchema } from '@/lib/supabase/schema-mode';

export async function POST(request: Request) {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return new Response(null, {status:401});
  const body = await request.json().catch(()=>null);
  if (!body || typeof body.room !== 'string' || !/^live:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.room)
    || !['poll','like','decline'].includes(body.action)) return new Response(null,{status:400});
  const {data,error} = await createServiceClient().rpc('vero_live_chemistry',{
    p_viewer:user.id,p_room:body.room,p_action:body.action,
  });
  if (error || !data) return new Response(null,{status:403});
  return Response.json({state:data.state,href:data.room?(usesConnectedSchema()?'/app/connect/':'/app/chats/')+data.room:undefined},
    {headers:{'Cache-Control':'private, no-store'}});
}
