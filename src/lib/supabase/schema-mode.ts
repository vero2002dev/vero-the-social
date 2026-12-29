export function usesConnectedSchema() {
  return process.env.NEXT_PUBLIC_VERO_DEPLOY_CHANNEL === 'staging' || process.env.VERO_DATABASE_SCHEMA === 'connected';
}

export function verifiedProfileStatus() {
  return usesConnectedSchema() ? 'approved' : 'verified';
}

export function appHome() {
  return '/app/live';
}
