import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const destination = new URL('/auth/reset-password', url.origin);
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(destination);
  }
  // Never redirect to a caller-supplied destination or expose auth details.
  destination.searchParams.set('error', 'invalid-link');
  return NextResponse.redirect(destination);
}
