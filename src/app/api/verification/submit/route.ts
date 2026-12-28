import { usesConnectedSchema, verifiedProfileStatus } from '@/lib/supabase/schema-mode';
import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { evidenceBucket, evidenceKinds, evidencePath, isSameOrigin, verificationNoticeUrl } from '@/lib/supabase/identity-verification';

export const runtime = 'nodejs';
const maxRequestBytes = 4_000_000;
const maxFileBytes = 1_300_000;

function go(request: Request, result: string) {
  return NextResponse.redirect(new URL(`/verification/required?result=${result}`, request.url), 303);
}

async function readForm(request: Request) {
  if (!request.body) throw new Error('Empty request');
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  const reader = request.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxRequestBytes) {
        await reader.cancel();
        throw new Error('Body too large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return new Response(Buffer.concat(chunks), {
    headers: { 'Content-Type': request.headers.get('content-type') ?? '' },
  }).formData();
}

async function normalizeImage(entry: FormDataEntryValue | null) {
  if (!(entry instanceof File) || entry.size < 1 || entry.size > maxFileBytes) {
    throw new Error('Invalid image size');
  }
  const image = sharp(Buffer.from(await entry.arrayBuffer()), { limitInputPixels: 24_000_000 });
  const { format, pages } = await image.metadata();
  if (!format || !['jpeg', 'png', 'webp'].includes(format) || (pages ?? 1) !== 1) {
    throw new Error('Unsupported image');
  }
  const result = await image.rotate().resize(1800, 1800, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82 }).toBuffer();
  if (result.length > 1_500_000) throw new Error('Processed image too large');
  return result;
}

export async function POST(request: Request) {
  if (!verificationNoticeUrl()) {
    return new Response(null, { status: 404 });
  }
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email_confirmed_at) return new Response(null, { status: 401 });

  const connected = usesConnectedSchema();
  const pendingRequest = supabase.from('verification_requests').select('id').eq('user_id', user.id).eq('status', 'pending');
  if (connected) pendingRequest.not('profile_photo_path', 'is', null);
  const profileRequest = connected
    ? supabase.from('profiles').select('terms_accepted_at, verification_status, identity_verified_at, banned_at').eq('id', user.id).single()
    : supabase.from('profiles').select('terms_accepted_at, verification_status, identity_verified_at').eq('id', user.id).single();
  const [profile, pending] = await Promise.all([
    profileRequest,
    pendingRequest.limit(1),
  ]);
  if (profile.error || pending.error) return go(request, 'unavailable');
  if (!profile.data.terms_accepted_at || profile.data.verification_status === 'banned' || ('banned_at' in profile.data && profile.data.banned_at)) {
    return new Response(null, { status: 403 });
  }
  if ((profile.data.verification_status === verifiedProfileStatus() && profile.data.identity_verified_at)
      || pending.data.length) return go(request, 'refresh');

  let files: Buffer[];
  let name: string;
  let profileType: 'single' | 'couple';
  try {
    const form = await readForm(request);
    const rawName = form.get('name');
    const rawType = form.get('profileType');
    if (typeof rawName !== 'string' || (rawType !== 'single' && rawType !== 'couple')
        || form.get('adult') !== 'yes') return go(request, 'invalid');
    name = rawName.trim();
    profileType = rawType;
    if (name.length < 2 || name.length > 60) return go(request, 'invalid');
    files = [];
    for (const kind of evidenceKinds) files.push(await normalizeImage(form.get(kind)));
  } catch {
    return go(request, 'invalid');
  }

  const service = createServiceClient();
  const id = randomUUID();
  const paths = evidenceKinds.map(kind => evidencePath(user.id, id, kind));
  const storage = service.storage.from(evidenceBucket);
  try {
    for (const [index, path] of paths.entries()) {
      const { error } = await storage.upload(path, files[index], { contentType: 'image/jpeg', upsert: false });
      if (error) throw error;
    }
  } catch {
    await storage.remove(paths);
    return go(request, 'unavailable');
  }

  const result = await service.rpc('submit_identity_verification', {
    p_user: user.id, p_request: id, p_profile_type: profileType, p_name: name,
  });
  if (!result.error) return go(request, 'refresh');

  // On an ambiguous network error, preserve files until the database confirms the outcome.
  if (['23505', '22023', '42501'].includes(result.error.code)) await storage.remove(paths);
  return go(request, result.error.code === '23505' ? 'refresh' : 'unavailable');
}
