import { verifiedProfileStatus } from '@/lib/supabase/schema-mode';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { evidenceBucket, evidencePath, evidenceResponse, isUuid } from '@/lib/supabase/identity-verification';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!isUuid(id)) return new Response(null, { status: 404 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response(null, { status: 401 });
  const { data: verified } = await supabase.rpc('is_verified', { profile_id: user.id });
  if (!verified) return new Response(null, { status: 403 });

  const service = createServiceClient();
  const { data: review } = await service.from('verification_requests').select('user_id, profile_photo_path')
    .eq('id', id).eq('status', 'approved').maybeSingle();
  if (!review?.profile_photo_path) return new Response(null, { status: 404 });

  const { data: profile } = await supabase.from('profiles').select('avatar_url').eq('id', review.user_id).eq('verification_status', verifiedProfileStatus()).maybeSingle();
  const { data: ownerVerified } = await supabase.rpc('is_verified', { profile_id: review.user_id });
  if (!ownerVerified) return new Response(null, { status: 404 });
  const path = evidencePath(review.user_id, id, 'profile');
  if (profile?.avatar_url !== `/api/verification/avatar/${id}` || review.profile_photo_path !== path) {
    return new Response(null, { status: 404 });
  }
  const { data: file } = await service.storage.from(evidenceBucket).download(path);
  return file ? evidenceResponse(file) : new Response(null, { status: 404 });
}
