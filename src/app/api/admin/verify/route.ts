import { usesConnectedSchema } from '@/lib/supabase/schema-mode';
import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { evidenceBucket, evidencePath, isSameOrigin, isUuid, livenessBucket, livenessPath } from '@/lib/supabase/identity-verification';

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response(null, { status: 401 });
  const { data: isAdmin } = await supabase.rpc('is_admin');
  if (!isAdmin) return new Response(null, { status: 403 });

  const form = await request.formData();
  const id = form.get('id');
  const action = form.get('action');
  if (!isUuid(id) || (action !== 'approve' && action !== 'reject')) {
    return new Response(null, { status: 400 });
  }
  if (action === 'approve' && form.get('confirmed') !== 'yes') {
    return new Response(null, { status: 400 });
  }

  const service = createServiceClient();
  const connected=usesConnectedSchema();
  if(connected&&action==='approve'&&form.get('confirmed_liveness')!=='yes'){
    // Cleanup retry is allowed only after a previously approved decision.
    const {data:existing}=await service.from('verification_requests').select('status').eq('id',id).maybeSingle();
    if(existing?.status!=='approved')return new Response(null,{status:400});
  }
  const { data, error } = await service.rpc('review_identity_verification', {
    p_reviewer: user.id, p_request: id, p_approve: action === 'approve',
  });
  if (error) return new Response(null, { status: 500 });

  const { data: review, error: readError } = await service.from('verification_requests')
    .select('user_id, status, profile_photo_path').eq('id', id).maybeSingle();
  if (readError) return new Response(null, { status: 500 });
  const expectedStatus = action === 'approve' ? 'approved' : 'rejected';
  if (!data && review?.status !== expectedStatus) return new Response(null, { status: 409 });

  if (review?.profile_photo_path) {
    const paths = [evidencePath(review.user_id, id, 'selfie'), evidencePath(review.user_id, id, 'proof')];
    if (expectedStatus === 'rejected') paths.push(evidencePath(review.user_id, id, 'profile'));
    const { error: cleanupFailed } = await service.storage.from(evidenceBucket).remove(paths);
    let liveCleanupFailed=false;
    if(connected){
      const {data:live,error:liveError}=await service.from('verification_requests').select('liveness_mime,liveness_path').eq('id',id).maybeSingle();
      if(liveError)liveCleanupFailed=true;
      else if(live?.liveness_mime&&live.liveness_path===livenessPath(review.user_id,id,live.liveness_mime)){
        const {error}=await service.storage.from(livenessBucket).remove([live.liveness_path]);
        liveCleanupFailed=!!error;
      }
    }
    if (cleanupFailed||liveCleanupFailed) {
      const url = new URL('/admin/verify', request.url);
      url.searchParams.set('cleanup', id);
      url.searchParams.set('action', action);
      return NextResponse.redirect(url, 303);
    }
  }

  return NextResponse.redirect(new URL('/admin/verify', request.url), 303);
}
