import { randomInt,randomUUID } from 'node:crypto';
import { createClient,createServiceClient } from '@/lib/supabase/server';
import { usesConnectedSchema } from '@/lib/supabase/schema-mode';
import { isSameOrigin,verificationNoticeUrl } from '@/lib/supabase/identity-verification';

export const runtime='nodejs';
export async function POST(request:Request){
  if(!usesConnectedSchema()||!verificationNoticeUrl())return new Response(null,{status:404});
  if(!isSameOrigin(request))return new Response(null,{status:403});
  const db=await createClient();
  const {data:{user},error}=await db.auth.getUser();
  if(error||!user?.email_confirmed_at)return new Response(null,{status:401});
  const {data,error:issueError}=await createServiceClient().rpc('vero_issue_verification_challenge',{
    p_user:user.id,p_challenge:randomUUID(),p_code:String(randomInt(100000,1000000)),
  });
  if(issueError||!data)return new Response(null,{status:issueError?.code==='42501'?403:503});
  return Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
}
