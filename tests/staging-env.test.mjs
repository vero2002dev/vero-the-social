import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stagingBuildEnvironment, checkStagingKey } from '../scripts/staging-env.mjs';
const stage='niyratbbfustnustjaqn', prod='morqibkmiknvwzdydrud';
const jwt=(ref,role)=>'test.'+Buffer.from(JSON.stringify({ref,role})).toString('base64url')+'.test';
const safe = {
 VERO_STAGING_SUPABASE_URL:'https://'+stage+'.supabase.co',
 VERO_STAGING_SUPABASE_ANON_KEY:jwt(stage,'anon'),
 VERO_STAGING_SERVICE_ROLE_KEY:jwt(stage,'service_role'),
 NEXT_PUBLIC_SUPABASE_URL:'https://'+prod+'.supabase.co',
 SUPABASE_SERVICE_ROLE_KEY:'production-fixture',
 VERO_CF_TURN_KEY_SECRET:'production-turn-fixture'
};
test('preview build requires explicit staging values and strips production credentials', ()=>{
 const result=stagingBuildEnvironment(safe);
 assert.equal(result.NEXT_PUBLIC_SUPABASE_URL,safe.VERO_STAGING_SUPABASE_URL);
 assert.equal(result.NEXT_PUBLIC_SUPABASE_ANON_KEY,safe.VERO_STAGING_SUPABASE_ANON_KEY);
 assert.equal(result.NEXT_PUBLIC_VERO_DEPLOY_CHANNEL,'staging');
 assert.equal(result.VERO_DATABASE_SCHEMA,'connected');
 assert.equal(result.SUPABASE_SERVICE_ROLE_KEY,'');
 assert.equal(result.VERO_CF_TURN_KEY_SECRET,'');
});
test('missing staging vars and production URL or JWT are rejected before build', ()=>{
 assert.throws(()=>stagingBuildEnvironment({NEXT_PUBLIC_SUPABASE_URL:safe.NEXT_PUBLIC_SUPABASE_URL}));
 assert.throws(()=>stagingBuildEnvironment({...safe,VERO_STAGING_SUPABASE_URL:safe.NEXT_PUBLIC_SUPABASE_URL}));
 assert.throws(()=>stagingBuildEnvironment({...safe,VERO_STAGING_SUPABASE_ANON_KEY:jwt(prod,'anon')}));
 assert.throws(()=>stagingBuildEnvironment({...safe,VERO_STAGING_SERVICE_ROLE_KEY:jwt(prod,'service_role')}));
 assert.throws(()=>stagingBuildEnvironment({...safe,VERO_STAGING_SERVICE_ROLE_KEY:jwt(stage,'anon')}));
});
test('new opaque keys supported with correct role prefix', ()=>{
 assert.ok(checkStagingKey('sb_publishable_fixture','anon'));
 assert.ok(checkStagingKey('sb_secret_fixture','service_role'));
 assert.equal(checkStagingKey('sb_secret_fixture','anon'),false);
});
