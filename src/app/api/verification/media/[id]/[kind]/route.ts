import { createClient, createServiceClient } from '@/lib/supabase/server';
import { evidenceBucket, evidencePath, evidenceResponse, isUuid, livenessBucket, livenessPath, livenessResponse } from '@/lib/supabase/identity-verification';

export async function GET(request: Request, context: { params: Promise<{ id: string; kind: string }> }) {
  const { id, kind } = await context.params;
  if (!isUuid(id) || (kind !== 'selfie' && kind !== 'proof' && kind !== 'profile' && kind !== 'liveness')) {
    return new Response(null, { status: 404 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response(null, { status: 401 });
  const { data: isAdmin } = await supabase.rpc('is_admin');
  if (!isAdmin) return new Response(null, { status: 403 });

  const { data: review } = await supabase.from('verification_requests')
    .select('user_id, profile_photo_path').eq('id', id).eq('status', 'pending').maybeSingle();
  if (!review?.profile_photo_path) return new Response(null, { status: 404 });

  if(kind==='liveness'){
    const service=createServiceClient();
    const {data:live}=await service.from('verification_requests').select('liveness_path,liveness_mime').eq('id',id).eq('status','pending').maybeSingle();
    if(!live?.liveness_mime||live.liveness_path!==livenessPath(review.user_id,id,live.liveness_mime))return new Response(null,{status:404});
    const {data:clip}=await service.storage.from(livenessBucket).download(live.liveness_path);
    return clip?livenessResponse(clip,live.liveness_mime,request.headers.get('range')):new Response(null,{status:404});
  }
  const { data: file } = await createServiceClient().storage.from(evidenceBucket)
    .download(evidencePath(review.user_id, id, kind));
  return file ? evidenceResponse(file) : new Response(null, { status: 404 });
}
