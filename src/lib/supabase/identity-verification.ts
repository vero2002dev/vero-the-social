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
  const staging = process.env.NEXT_PUBLIC_VERO_DEPLOY_CHANNEL === 'staging';
  const url = staging ? process.env.VERO_STAGING_VERIFICATION_PRIVACY_NOTICE_URL : process.env.VERO_VERIFICATION_PRIVACY_NOTICE_URL;
  const enabled = staging ? process.env.VERO_STAGING_ENABLE_VERIFICATION_UPLOADS : process.env.VERO_ENABLE_VERIFICATION_UPLOADS;
  if (enabled !== 'true' || !url) return null;
  try {
    return new URL(url).protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

export const livenessBucket='identity-liveness';
export type LivenessMime='video/mp4'|'video/webm';
export function livenessPath(userId:string,requestId:string,mime:LivenessMime){
  return `${userId}/${requestId}/liveness.${mime==='video/mp4'?'mp4':'webm'}`;
}

export function livenessResponse(file:Blob,mime:LivenessMime,range:string|null){
  const headers:Record<string,string>={'Content-Type':mime,'Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Accept-Ranges':'bytes',
    'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"};
  if(range){
    const match=/^bytes=(\d+)-(\d*)$/.exec(range);
    const start=match?Number(match[1]):-1, end=match&&match[2]?Math.min(Number(match[2]),file.size-1):file.size-1;
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=file.size||end<start){
      return new Response(null,{status:416,headers:{...headers,'Content-Range':`bytes */${file.size}`}});
    }
    return new Response(file.slice(start,end+1),{status:206,headers:{...headers,'Content-Range':`bytes ${start}-${end}/${file.size}`,'Content-Length':String(end-start+1)}});
  }
  return new Response(file,{headers:{...headers,'Content-Length':String(file.size)}});
}
