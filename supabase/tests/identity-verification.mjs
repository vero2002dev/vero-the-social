import { testSecurity } from './security-hardening.mjs';
import { testPremium } from './premium.mjs';
import { testDiscoveryFilters } from './discovery-filters.mjs';
import { testChemistry } from './live-chemistry.mjs';
import { testLive } from './live-queue.mjs';
import { testVideo } from './video.mjs';
import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const db = new PGlite();
const a = '10000000-0000-4000-8000-000000000001';
const b = '10000000-0000-4000-8000-000000000002';
const admin = '10000000-0000-4000-8000-000000000003';
const ra = '20000000-0000-4000-8000-000000000001';
const rb = '20000000-0000-4000-8000-000000000002';
const reject = '20000000-0000-4000-8000-000000000003';

async function role(name, user = '') {
  await db.exec(`RESET ROLE; SET ROLE ${name}; SELECT set_config('request.jwt.claim.sub','${user}',false)`);
}
async function scalar(sql) {
  const { rows } = await db.query(sql);
  return Object.values(rows[0])[0];
}
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
  CREATE SCHEMA auth; CREATE SCHEMA storage;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email_confirmed_at timestamptz);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
    AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  CREATE TABLE storage.objects (bucket_id text, name text, PRIMARY KEY(bucket_id, name));
  ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql
    AS $$ SELECT regexp_split_to_array($1, '/') $$;
  CREATE FUNCTION uuid_generate_v4() RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;
  CREATE PUBLICATION supabase_realtime;
  GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role;
`);
for (const name of (await readdir('supabase/migrations')).filter(n => n.endsWith('.sql')).sort()) {
  const sql = await readFile('supabase/migrations/' + name, 'utf8');
  try {
    await db.exec(sql.replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";', ''));
  } catch (error) {
    throw new Error(`Migration failed: ${name}: ${error.message}`, { cause: error });
  }
}
await db.exec(`
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public, storage TO authenticated, service_role;
  INSERT INTO auth.users VALUES ('${a}', now()), ('${b}', now()), ('${admin}', now());
  INSERT INTO public.admin_users (user_id, email) VALUES ('${admin}', 'moderator@example.invalid');
  INSERT INTO storage.objects VALUES ${[[a,ra],[b,rb],[b,reject]].flatMap(([u,r]) =>
    ['profile','selfie','proof'].map(f => `('identity-evidence','${u}/${r}/${f}.jpg')`)).join(',')};
`);
assert.equal(await scalar(`SELECT verification_status FROM profiles WHERE id='${admin}'`), 'unverified');
for (const user of [a, b]) {
  await role('authenticated', user);
  await db.exec(`UPDATE profiles SET terms_accepted_at = now() WHERE id = '${user}'`);
}
await role('authenticated', a);
assert.equal(await scalar('SELECT count(*)::int FROM storage.objects'), 0);
await assert.rejects(db.exec(`UPDATE profiles SET verification_status='verified' WHERE id='${a}'`), { code: '42501' });
await assert.rejects(db.exec(`SELECT submit_identity_verification('${a}','${ra}','single','Alex')`), { code: '42501' });
await assert.rejects(db.exec(`SELECT review_identity_verification('${admin}','${ra}',true)`), { code: '42501' });
assert.equal(await scalar('SELECT count(*)::int FROM get_candidates(10)'), 0);
await role('service_role');
await db.exec(`SELECT submit_identity_verification('${a}','${ra}','single','Alex')`);
await db.exec(`SELECT submit_identity_verification('${b}','${reject}','couple','Bea e Chris')`);
await assert.rejects(db.exec(`SELECT submit_identity_verification('${b}','${rb}','couple','Bea e Chris')`), { code: '23505' });
await assert.rejects(db.exec(`SELECT review_identity_verification('${a}','${ra}',true)`), { code: '42501' });
assert.equal(await scalar(`SELECT review_identity_verification('${admin}','${reject}',false)`), true);
await db.exec(`SELECT submit_identity_verification('${b}','${rb}','couple','Bea e Chris')`);
assert.equal(await scalar(`SELECT review_identity_verification('${admin}','${ra}',true)`), true);
assert.equal(await scalar(`SELECT review_identity_verification('${admin}','${rb}',true)`), true);
assert.equal(await scalar(`SELECT review_identity_verification('${admin}','${rb}',false)`), false);
await testSecurity({ db, scalar, role, a, b, outsider: admin, connected: false });
await testPremium({ db, scalar, role, a, b, outsider: admin });
await testDiscoveryFilters({ db, scalar, role, a, b, outsider: admin, connected: false });
await testLive({ db, scalar, role, a, b, outsider: admin });
await testChemistry({ db, scalar, role, a, b, outsider: admin });
await role('authenticated', a);
assert.equal(await scalar(`SELECT avatar_locked FROM profiles WHERE id='${a}'`), true);
await assert.rejects(db.exec(`UPDATE profiles SET avatar_url='changed' WHERE id='${a}'`), { code: '42501' });
await assert.rejects(db.exec(`UPDATE profiles SET profile_type='couple', couple_name='Other' WHERE id='${a}'`), { code: '42501' });
assert.equal(await scalar('SELECT count(*)::int FROM get_candidates(10)'), 1);
assert.deepEqual(await scalar(`SELECT handle_new_swipe('${b}', 'like')`), { is_match: false });
await role('authenticated', b);
const match = await scalar(`SELECT handle_new_swipe('${a}', 'like')`);
assert.equal(match.is_match, true);
const id = match.connection_id;
assert.equal(await scalar(`SELECT count(*)::int FROM connection_members WHERE connection_id='${id}'`), 2);
await db.exec(`INSERT INTO messages (connection_id, sender_id, body) VALUES ('${id}', '${b}', 'Olá!')`);
await role('authenticated', a);
assert.equal(await scalar(`SELECT body FROM messages WHERE connection_id='${id}'`), 'Olá!');
await testVideo({ db, scalar, role, a, b, outsider: admin, room: id });
await db.exec(`INSERT INTO reports (reporter_id, reported_profile_id, reason) VALUES ('${a}','${b}','Test')`);
await db.exec(`UPDATE connections SET status='blocked' WHERE id='${id}'`);
await role('authenticated', b);
assert.equal(await scalar(`SELECT count(*)::int FROM connection_members WHERE connection_id='${id}'`), 0);
await assert.rejects(db.exec(`INSERT INTO messages (connection_id, sender_id, body) VALUES ('${id}', '${b}', 'Blocked')`), { code: '42501' });
assert.deepEqual(await scalar(`SELECT handle_new_swipe('${a}', 'like')`), { is_match: false });
await assert.rejects(scalar(`SELECT vero_video_signal('${id}','poll')`), { code: '42501' });
assert.equal(await scalar(`SELECT vero_has_intro('${a}')`), false);
await db.close();
console.log('Verification permissions, moderator decisions, avatar lock, discovery, mutual match, message, report and block passed.');
