export function usesConnectedSchema() {
  return process.env.VERO_DATABASE_SCHEMA === 'connected';
}

export function verifiedProfileStatus() {
  return usesConnectedSchema() ? 'approved' : 'verified';
}

export function appHome() {
  return '/app/live';
}
