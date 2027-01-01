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
const outsider = '10000000-0000-4000-8000-000000000004';
const ra = '20000000-0000-4000-8000-000000000001';
const rb = '20000000-0000-4000-8000-000000000002';
const legacy = '20000000-0000-4000-8000-000000000003';
const retry = '20000000-0000-4000-8000-000000000004';

async function role(name, user = '') {
  await db.exec(`RESET ROLE; SET ROLE ${name}; SELECT set_config('request.jwt.claim.sub','${user}',false)`);
}
async function scalar(query) {
  const { rows } = await db.query(query);
  return Object.values(rows[0])[0];
}

// The fixture mirrors the columns and constraints read from the connected project.
// Supabase's HTTP services are outside the scope of this database test.
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
  CREATE SCHEMA auth; CREATE SCHEMA storage;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email_confirmed_at timestamptz);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
    AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  CREATE TABLE storage.objects (bucket_id text, name text, PRIMARY KEY(bucket_id, name));
  ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  CREATE POLICY fixture_storage ON storage.objects FOR SELECT TO authenticated USING (true);
  CREATE TYPE public.profile_type AS ENUM ('single','couple');
  CREATE TABLE profiles (id uuid PRIMARY KEY REFERENCES auth.users, nickname text, display_name text, avatar_url text,
    avatar_path text, verified_at timestamptz, terms_accepted_at timestamptz, profile_type profile_type DEFAULT 'single',
    verification_status text NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending','approved','rejected')),
    baseline_photo_id uuid, banned_at timestamptz, strikes int NOT NULL DEFAULT 0, is_admin bool DEFAULT false,
    created_at timestamptz DEFAULT now());
  CREATE TABLE admin_users (user_id uuid PRIMARY KEY REFERENCES auth.users);
  CREATE TABLE verification_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES profiles,
    type text NOT NULL CHECK(type IN ('initial','profile_change')), challenge_code text NOT NULL,
    status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','cancelled')),
    reviewed_at timestamptz, reviewed_by uuid, created_at timestamptz DEFAULT now());
  CREATE TABLE matches (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user1 uuid NOT NULL REFERENCES auth.users,
    user2 uuid NOT NULL REFERENCES auth.users,
    user_min uuid GENERATED ALWAYS AS (least(user1,user2)) STORED,
    user_max uuid GENERATED ALWAYS AS (greatest(user1,user2)) STORED,
    UNIQUE(user1,user2), UNIQUE(user_min,user_max),
    CHECK(user1 < user2), status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','expired','blocked')),
    created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz);
  CREATE TABLE conversations (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, match_id bigint UNIQUE REFERENCES matches,
    created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE messages (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, conversation_id bigint NOT NULL REFERENCES conversations,
    sender_id uuid NOT NULL REFERENCES profiles, type text NOT NULL, text text, image_path text,
    CHECK((type='text' AND text IS NOT NULL AND image_path IS NULL) OR (type='image' AND image_path IS NOT NULL)),
    created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE reports (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, reporter uuid NOT NULL, reported uuid NOT NULL,
    reason text NOT NULL, details text);
  CREATE TABLE blocks (blocker uuid, blocked uuid, PRIMARY KEY(blocker,blocked));
  CREATE FUNCTION public._is_admin(p_user uuid) RETURNS bool LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = '' AS $$ SELECT EXISTS (SELECT FROM public.admin_users WHERE user_id = p_user) $$;
  CREATE FUNCTION public._is_banned(p_user uuid) RETURNS bool LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = '' AS $$ SELECT EXISTS (SELECT FROM public.profiles WHERE id = p_user AND banned_at IS NOT NULL) $$;
  CREATE FUNCTION public._is_blocked(a uuid,b uuid) RETURNS bool LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = '' AS $$ SELECT EXISTS (SELECT FROM public.blocks WHERE (blocker=a AND blocked=b) OR (blocker=b AND blocked=a)) $$;
  CREATE FUNCTION public._can_access_conversation(r bigint, viewer uuid) RETURNS bool LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = '' AS $$ SELECT EXISTS (SELECT FROM public.conversations c JOIN public.matches m ON m.id=c.match_id
     WHERE c.id=r AND viewer IN (m.user1,m.user2) AND m.status='active' AND NOT public._is_blocked(m.user1,m.user2)
     AND NOT public._is_banned(m.user1) AND NOT public._is_banned(m.user2)) $$;
  CREATE FUNCTION public.rpc_start_verification(p_type text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
    DECLARE rid uuid; BEGIN
      UPDATE public.verification_requests SET status='cancelled' WHERE user_id=auth.uid() AND status='pending';
      INSERT INTO public.verification_requests(user_id,type,challenge_code) VALUES (auth.uid(),p_type,'legacy') RETURNING id INTO rid;
      UPDATE public.profiles SET verification_status='pending' WHERE id=auth.uid();
      RETURN rid;
    END $$;
  ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
  ALTER TABLE verification_requests ENABLE ROW LEVEL SECURITY;
  ALTER TABLE matches ENABLE ROW LEVEL SECURITY;
  ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
  ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
  CREATE POLICY fixture_profile_select ON profiles FOR SELECT TO authenticated USING (true);
  CREATE POLICY fixture_profile_own ON profiles FOR UPDATE TO authenticated USING (id=auth.uid()) WITH CHECK (id=auth.uid());
  CREATE POLICY fixture_request_own ON verification_requests FOR SELECT TO authenticated USING (user_id=auth.uid());
  CREATE POLICY fixture_request_insert ON verification_requests FOR INSERT TO authenticated WITH CHECK (user_id=auth.uid());
  CREATE POLICY fixture_match_select ON matches FOR SELECT TO authenticated USING (auth.uid() IN (user1,user2));
  CREATE POLICY fixture_match_update ON matches FOR UPDATE TO authenticated USING (auth.uid() IN (user1,user2));
  CREATE POLICY fixture_conversation ON conversations FOR SELECT TO authenticated USING (_can_access_conversation(id,auth.uid()));
  CREATE POLICY fixture_message_read ON messages FOR SELECT TO authenticated USING (_can_access_conversation(conversation_id,auth.uid()));
  CREATE POLICY fixture_message_write ON messages FOR INSERT TO authenticated WITH CHECK (
    sender_id=auth.uid() AND _can_access_conversation(conversation_id,auth.uid()));
  GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role;
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public, storage TO authenticated, service_role;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
  INSERT INTO auth.users VALUES ('${a}',now()),('${b}',now()),('${admin}',now()),('${outsider}',now());
  INSERT INTO profiles (id,terms_accepted_at) VALUES ('${a}',now()),('${b}',now()),('${admin}',now()),('${outsider}',now());
  UPDATE profiles SET verification_status='approved', verified_at=now() WHERE id='${b}';
  INSERT INTO admin_users VALUES ('${admin}');
  INSERT INTO verification_requests(id,user_id,type,challenge_code) VALUES ('${legacy}','${b}','initial','legacy');
`);
const path = 'supabase/connected/migrations/';
for (const name of (await readdir(path)).filter(n => n.endsWith('.sql')).sort()) {
  await db.exec(await readFile(path + name, 'utf8'));
}
await db.exec(`
  INSERT INTO storage.objects VALUES ${[[a,ra],[b,rb],[a,retry]].flatMap(([u,r]) =>
    ['profile','selfie','proof'].map(f => `('identity-evidence','${u}/${r}/${f}.jpg')`).concat(`('identity-liveness','${u}/${r}/liveness.webm')`)).join(',')};
`);
await role('authenticated', a);
assert.equal(await scalar('SELECT count(*)::int FROM storage.objects'), 0);
await assert.rejects(db.exec(`UPDATE profiles SET verification_status='approved' WHERE id='${a}'`), { code: '42501' });
await assert.rejects(db.exec(`INSERT INTO verification_requests(user_id,type,challenge_code,status)
  VALUES ('${a}','initial','forged','approved')`), { code: '42501' });
await assert.rejects(db.exec(`SELECT submit_identity_verification('${a}','${ra}','single','Alex')`), { code: '42501' });

await role('service_role');
await db.exec(`SELECT submit_identity_verification('${a}','${retry}','single','Alex')`);
assert.equal(await scalar(`SELECT review_identity_verification('${admin}','${retry}',true)`),false,'legacy photo-only request cannot be approved');
assert.equal(await scalar(`SELECT review_identity_verification('${admin}','${retry}',false)`), true);
const ca='30000000-0000-4000-8000-000000000001',cb='30000000-0000-4000-8000-000000000002';
const issued=await scalar(`SELECT vero_issue_verification_challenge('${a}','${ca}','123456')`);
assert.equal(issued.code,'123456');
assert.equal((await scalar(`SELECT vero_issue_verification_challenge('${a}','${cb}','654321')`)).id,ca);
await assert.rejects(db.exec(`SELECT vero_submit_live_identity('${a}','${ra}','single','Alex','${cb}','video/webm')`),{code:'22023'});
await db.exec(`UPDATE vero_verification_challenges SET expires_at=now()-interval '1 second' WHERE user_id='${a}'`);
await assert.rejects(db.exec(`SELECT vero_submit_live_identity('${a}','${ra}','single','Alex','${ca}','video/webm')`),{code:'22023'});
await db.exec(`SELECT vero_issue_verification_challenge('${a}','${ca}','123456')`);
await db.exec(`SELECT vero_submit_live_identity('${a}','${ra}','single','Alex','${ca}','video/webm')`);
assert.equal(await scalar(`SELECT count(*)::int FROM vero_verification_challenges WHERE user_id='${a}'`),0);
await assert.rejects(db.exec(`SELECT vero_submit_live_identity('${a}','${retry}','single','Alex','${ca}','video/webm')`),{code:'22023'});
await db.exec(`SELECT vero_issue_verification_challenge('${b}','${cb}','654321')`);
await db.exec(`SELECT vero_submit_live_identity('${b}','${rb}','couple','Bea e Chris','${cb}','video/webm')`);
await role('authenticated',a);
await assert.rejects(db.exec(`SELECT vero_issue_verification_challenge('${a}','${ca}','123456')`),{code:'42501'});
await assert.rejects(db.exec("SELECT * FROM vero_verification_challenges"),{code:'42501'});
assert.equal(await scalar("SELECT count(*)::int FROM storage.objects WHERE bucket_id='identity-liveness'"),0);
console.log('Verification challenge: expiry, replay, ownership, private video and legacy approval protection passed.');
await role('service_role');
assert.equal(await scalar(`SELECT status FROM verification_requests WHERE id='${legacy}'`), 'pending');
assert.equal(await scalar(`SELECT verification_status FROM profiles WHERE id='${b}'`), 'approved');
await role('authenticated', a);
await assert.rejects(db.exec("SELECT rpc_start_verification('initial')"), { code: '42501' });
await role('authenticated', admin);
assert.equal(await scalar('SELECT is_admin()'), true);
assert.equal(await scalar(`SELECT count(*)::int FROM verification_requests WHERE status='pending'`), 2);
await role('service_role');
assert.equal(await scalar(`SELECT review_identity_verification('${admin}','${legacy}',true)`), false);
assert.equal(await scalar(`SELECT review_identity_verification('${admin}','${ra}',true)`), true);
assert.equal(await scalar(`SELECT review_identity_verification('${admin}','${rb}',true)`), true);
assert.equal(await scalar(`SELECT verification_status FROM profiles WHERE id='${a}'`), 'approved');
await testSecurity({ db, scalar, role, a, b, outsider: outsider, connected: true });
await testPremium({ db, scalar, role, a, b, outsider: outsider });
await testDiscoveryFilters({ db, scalar, role, a, b, outsider: outsider, connected: true });
await testLive({ db, scalar, role, a, b, outsider: outsider });
await testChemistry({ db, scalar, role, a, b, outsider: outsider });
await role('authenticated', a);
assert.equal(await scalar(`SELECT is_verified('${a}')`), true);
await assert.rejects(db.exec(`UPDATE profiles SET avatar_url='changed' WHERE id='${a}'`), { code: '42501' });
assert.equal(await scalar('SELECT count(*)::int FROM vero_connections()'), 0);
await db.exec(`UPDATE profiles SET vero_discoverable=true WHERE id='${a}'`);
await role('authenticated', b);
await db.exec(`UPDATE profiles SET vero_discoverable=true WHERE id='${b}'`);
assert.equal(await scalar('SELECT count(*)::int FROM vero_connections()'), 1);
await assert.rejects(db.exec(`SELECT vero_connection_action('${b}','${a}','request')`), { code: '42501' });
await role('service_role');
assert.equal(await scalar(`SELECT vero_connection_action('${b}','${a}','request')`), true);
assert.equal(await scalar(`SELECT vero_connection_action('${b}','${a}','accept')`), false);
assert.equal(await scalar(`SELECT vero_connection_action('${a}','${b}','accept')`), true);
const room = await scalar('SELECT id::text FROM conversations');
assert.equal(await scalar('SELECT user_min FROM matches'), a);
assert.equal(await scalar('SELECT user_max FROM matches'), b);
await role('authenticated', outsider);
assert.equal(await scalar(`SELECT vero_room(${room})`), null);
assert.equal(await scalar(`SELECT vero_room_participant(${room}, '${a}')`), null);
assert.equal(await scalar(`SELECT _can_access_conversation(${room}, '${a}')`), false);
await role('authenticated',a);
assert.equal(await scalar(`SELECT _can_access_conversation(${room}, '${a}')`), true);
assert.equal(await scalar(`SELECT _can_access_conversation(${room}, '${b}')`), false);
await testVideo({ db, scalar, role, a, b, outsider: outsider, room: room });
await role('service_role');
assert.equal(await scalar(`SELECT vero_room_action('${b}',${room},'send','Olá')`), true);
await role('authenticated', a);
assert.equal((await scalar(`SELECT vero_room(${room})`)).messages[0].body, 'Olá');
await role('service_role');
assert.equal(await scalar(`SELECT vero_room_action('${a}',${room},'report','Teste de moderação')`), true);
assert.equal(await scalar(`SELECT vero_room_action('${b}',${room},'send','Depois do bloqueio')`), false);
assert.equal(await scalar('SELECT count(*)::int FROM reports'), 1);
await role('authenticated', b);
assert.equal(await scalar(`SELECT vero_room(${room})`), null);
await assert.rejects(scalar(`SELECT vero_video_signal('${room}','poll')`), { code: '42501' });
assert.equal(await scalar(`SELECT vero_has_intro('${a}')`), false);
// Moderator queue: ordinary clients cannot read reports or call admin RPCs.
await assert.rejects(db.exec("SELECT * FROM reports"),{code:'42501'});
await assert.rejects(db.exec(`SELECT vero_admin_overview('${admin}')`),{code:'42501'});
await assert.rejects(db.exec(`SELECT vero_admin_review_report('${admin}',1,'suspend','forged')`),{code:'42501'});
await role('authenticated',admin);
await assert.rejects(db.exec(`SELECT vero_admin_report_list('${admin}',false)`),{code:'42501'});
await role('service_role');
await assert.rejects(db.exec(`SELECT vero_admin_overview('${outsider}')`),{code:'42501'});
await assert.rejects(db.exec(`SELECT vero_admin_review_report('${outsider}',1,'suspend','forged')`),{code:'42501'});
assert.equal((await scalar(`SELECT vero_admin_overview('${admin}')`)).reports_pending,1);
assert.equal((await db.query(`SELECT * FROM vero_admin_report_list('${admin}',false)`)).rows.length,1);
const reportId=await scalar('SELECT id::text FROM reports LIMIT 1');
assert.equal(await scalar(`SELECT vero_admin_review_report('${admin}',${reportId},'suspend',' ')`),'invalid');
assert.equal(await scalar(`SELECT vero_admin_review_report('${admin}',${reportId},'suspend','Test decision')`),'saved');
assert.equal(await scalar(`SELECT vero_admin_review_report('${admin}',${reportId},'dismiss','Duplicate')`),'reviewed');
assert.equal(await scalar(`SELECT banned_at IS NOT NULL FROM profiles WHERE id='${b}'`),true);
assert.equal(await scalar(`SELECT is_verified('${b}')`),false);
assert.equal((await scalar(`SELECT vero_admin_overview('${admin}')`)).reports_reviewed,1);
assert.equal((await db.query(`SELECT * FROM vero_admin_report_list('${admin}',true)`)).rows[0].decision,'suspend');
const adminReport=await scalar(`INSERT INTO reports(reporter,reported,reason) VALUES ('${a}','${admin}','Test') RETURNING id::text`);
assert.equal(await scalar(`SELECT vero_admin_review_report('${admin}',${adminReport},'suspend','Test')`),'protected');
assert.equal(await scalar(`SELECT vero_admin_review_report('${admin}',${adminReport},'dismiss','No violation')`),'saved');
assert.equal(await scalar(`SELECT banned_at IS NULL FROM profiles WHERE id='${admin}'`),true);
console.log('Admin: private queue, service-only RPCs, authorization, audited decisions, suspension and admin protection passed.');
await db.close();
console.log('Connected schema passed verification, privacy checks, consent, first message and report/block.');
