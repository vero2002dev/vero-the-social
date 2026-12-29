import { createHmac, randomUUID } from 'node:crypto';

type Env = Record<string, string | undefined>;
type IceReply = { iceServers: RTCIceServer[]; iceTransportPolicy: 'relay' | 'all'; expiresAt: number | null };
const TTL = 3600;
const split = (value?: string) => value?.split(',').map(s => s.trim()).filter(Boolean) ?? [];
const turnUrl = (url: string) => /^turns?:[^\s]+$/i.test(url);
const stunUrl = (url: string) => /^stuns?:[^\s]+$/i.test(url);

function sanitizeServers(value: unknown): RTCIceServer[] {
  if (!Array.isArray(value)) throw new Error('Invalid TURN response');
  const servers: RTCIceServer[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const urls = (Array.isArray(entry.urls) ? entry.urls : [entry.urls]).filter((url: unknown): url is string =>
      typeof url === 'string' && (turnUrl(url) || stunUrl(url)));
    const relay = urls.filter(turnUrl);
    const stun = urls.filter(stunUrl);
    if (stun.length) servers.push({ urls: stun });
    if (relay.length && typeof entry.username === 'string' && entry.username &&
      typeof entry.credential === 'string' && entry.credential) {
      servers.push({ urls: relay, username: entry.username, credential: entry.credential });
    }
  }
  if (!servers.some(s => (Array.isArray(s.urls) ? s.urls : [s.urls]).some(turnUrl))) throw new Error('No TURN relay');
  return servers;
}

export async function makeIceConfiguration(env: Env, request: typeof fetch = fetch, now = Date.now()): Promise<IceReply> {
  const expiry = Math.floor(now / 1000) + TTL;
  const provider = env.VERO_TURN_PROVIDER;
  if (provider === 'cloudflare') {
    const key = env.VERO_CF_TURN_KEY_ID;
    const secret = env.VERO_CF_TURN_KEY_SECRET;
    if (!key || !/^[a-zA-Z0-9_-]+$/.test(key) || !secret) throw new Error('TURN not configured');
    const response = await request('https://rtc.live.cloudflare.com/v1/turn/keys/' + encodeURIComponent(key) + '/credentials/generate-ice-servers', {
      method: 'POST', headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: TTL }), cache: 'no-store', signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error('TURN unavailable');
    const payload = await response.json();
    return { iceServers: sanitizeServers(payload.iceServers), iceTransportPolicy: 'relay', expiresAt: expiry * 1000 };
  }
  if (provider === 'coturn' || (!provider && env.VERO_TURN_SECRET)) {
    const urls = split(env.VERO_TURN_URLS).filter(turnUrl);
    if (!urls.length || !env.VERO_TURN_SECRET) throw new Error('TURN not configured');
    // Use a random opaque identifier rather than the account's UUID.
    const username = expiry + ':' + randomUUID();
    const credential = createHmac('sha1', env.VERO_TURN_SECRET).update(username).digest('base64');
    return { iceServers: [{ urls, username, credential }], iceTransportPolicy: 'relay', expiresAt: expiry * 1000 };
  }
  if (!provider && env.NODE_ENV !== 'production' && env.VERO_ALLOW_DIRECT_VIDEO_IN_DEV === 'true') {
    return { iceServers: split(env.VERO_STUN_URL).filter(stunUrl).map(url => ({ urls: url })), iceTransportPolicy: 'all', expiresAt: null };
  }
  // No silent peer-to-peer fallback in deployment; do not expose peer IP addresses.
  throw new Error('TURN not configured');
}

export function validVideoRoom(room: unknown): room is string {
  return typeof room === 'string' && /^(?:[0-9]{1,19}|(?:live:)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(room);
}
