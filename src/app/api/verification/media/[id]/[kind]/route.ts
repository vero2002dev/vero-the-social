import { createClient, createServiceClient } from '@/lib/supabase/server';
import { evidenceBucket, evidencePath, evidenceResponse, isUuid } from '@/lib/supabase/identity-verification';

export async function GET(_request: Request, context: { params: Promise<{ id: string; kind: string }> }) {
  const { id, kind } = await context.params;
  if (!isUuid(id) || (kind !== 'selfie' && kind !== 'proof' && kind !== 'profile')) {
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

  const { data: file } = await createServiceClient().storage.from(evidenceBucket)
    .download(evidencePath(review.user_id, id, kind));
  return file ? evidenceResponse(file) : new Response(null, { status: 404 });
}
