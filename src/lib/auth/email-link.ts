export type EmailLink = { type: 'email' | 'recovery'; token_hash: string };

// The secret stays in the URL fragment (never in the HTTP request or referrer).
export function parseEmailLink(search: string, hash: string): EmailLink | null {
  const params = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ''));
  const types = params.getAll('type');
  const tokens = fragment.getAll('token_hash');
  if (types.length !== 1 || tokens.length !== 1) return null;
  const type = types[0];
  const token_hash = tokens[0];
  if ((type !== 'email' && type !== 'recovery') || !/^[A-Za-z0-9_-]{20,256}$/.test(token_hash)) return null;
  return { type, token_hash };
}
export function emailLinkDestination(type: EmailLink['type']) {
  return type === 'recovery' ? '/auth/reset-password' : '/app/live';
}
