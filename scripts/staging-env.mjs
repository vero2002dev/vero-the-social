const STAGING_REF = 'niyratbbfustnustjaqn';
const STAGING_URL = 'https://' + STAGING_REF + '.supabase.co';

export function checkStagingKey(value, role) {
  if (typeof value !== 'string' || !value) return false;
  if (role === 'anon' && /^sb_publishable_[a-zA-Z0-9_-]+$/.test(value)) return true;
  if (role === 'service_role' && /^sb_secret_[a-zA-Z0-9_-]+$/.test(value)) return true;
  try {
    const parts = value.split('.');
    if (parts.length !== 3) return false;
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return claims.ref === STAGING_REF && claims.role === role;
  } catch { return false; }
}

export function stagingBuildEnvironment(env) {
  if (env.VERO_STAGING_SUPABASE_URL !== STAGING_URL) throw new Error('Configure the isolated VERO staging Supabase URL.');
  if (!checkStagingKey(env.VERO_STAGING_SUPABASE_ANON_KEY, 'anon')) throw new Error('Configure the staging publishable Supabase key.');
  if (!checkStagingKey(env.VERO_STAGING_SERVICE_ROLE_KEY, 'service_role')) throw new Error('Configure the staging server-only Supabase key.');
  return {
    ...env,
    NEXT_PUBLIC_SUPABASE_URL: STAGING_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: env.VERO_STAGING_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_VERO_DEPLOY_CHANNEL: 'staging',
    NEXT_PUBLIC_VERO_VIDEO_DIAGNOSTICS: 'true',
    VERO_DATABASE_SCHEMA: 'connected',
    // Never pass inherited production service or TURN secrets to the preview builder.
    SUPABASE_SERVICE_ROLE_KEY: '',
    VERO_CF_TURN_KEY_ID: '',
    VERO_CF_TURN_KEY_SECRET: '',
    VERO_TURN_SECRET: '',
    VERO_TURN_URLS: '',
  };
}
