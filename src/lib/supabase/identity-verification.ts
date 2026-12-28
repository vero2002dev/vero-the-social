import 'server-only';

export const evidenceBucket = 'identity-evidence';
export const evidenceKinds = ['selfie', 'proof', 'profile'] as const;
export type EvidenceKind = typeof evidenceKinds[number];

export function evidencePath(userId: string, requestId: string, kind: EvidenceKind) {
  return `${userId}/${requestId}/${kind}.jpg`;
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

export function isSameOrigin(request: Request) {
  const value = request.headers.get('origin');
  if (!value) return false;
  try {
    const origin = new URL(value);
    const target = new URL(request.url);
    // Standalone Next.js can normalize a loopback request URL to localhost.
    return origin.protocol === target.protocol &&
      (origin.host === target.host || origin.host === request.headers.get('host'));
  } catch {
    return false;
  }
}

export function evidenceResponse(file: Blob) {
  return new Response(file, {
    headers: {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
    },
  });
}

export function verificationNoticeUrl() {
  const url = process.env.VERO_VERIFICATION_PRIVACY_NOTICE_URL;
  if (process.env.VERO_ENABLE_VERIFICATION_UPLOADS !== 'true' || !url) return null;
  try {
    return new URL(url).protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}
