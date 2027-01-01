import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
// Node 20 is the project's deployment runtime; compile isolated modules for tests.
async function importTs(path) {
  const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{ compilerOptions:{ module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020 } }).outputText;
  return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
}
const { makeIceConfiguration, validVideoRoom } = await importTs('../src/lib/video/turn.ts');

test('managed TURN credentials are requested server-side, relay-only and sanitized', async () => {
  const env = { VERO_TURN_PROVIDER:'cloudflare',VERO_CF_TURN_KEY_ID:'fixture-key',VERO_CF_TURN_KEY_SECRET:'fixture-server-secret' };
  const mock = async (url, opts) => {
    assert.equal(url, 'https://rtc.live.cloudflare.com/v1/turn/keys/fixture-key/credentials/generate-ice-servers');
    assert.equal(opts.headers.Authorization, 'Bearer fixture-server-secret');
    assert.equal(JSON.parse(opts.body).ttl,3600);
    return Response.json({iceServers:[{urls:['stun:example.test','invalid:bad']},{urls:['turn:example.test?transport=udp','turns:example.test:443?transport=tcp'],username:'temporary',credential:'ephemeral',secret:'must-not-leak'}],secret:'provider-field'});
  };
  const result=await makeIceConfiguration(env,mock,0);
  assert.equal(result.iceTransportPolicy,'relay');
  assert.equal(result.expiresAt,3600000);
  assert.equal(result.iceServers.length,2);
  assert.equal(result.iceServers[1].credential,'ephemeral');
  assert.ok(!JSON.stringify(result).includes('secret'));
  assert.ok(!JSON.stringify(result).includes('invalid'));
});

test('missing relay or provider failure produces no direct fallback', async () => {
  await assert.rejects(makeIceConfiguration({NODE_ENV:'production',VERO_ALLOW_DIRECT_VIDEO_IN_DEV:'true'}));
  const env={VERO_TURN_PROVIDER:'cloudflare',VERO_CF_TURN_KEY_ID:'test',VERO_CF_TURN_KEY_SECRET:'test'};
  await assert.rejects(makeIceConfiguration(env,async()=>Response.json({iceServers:[{urls:'stun:example.test'}]})));
  await assert.rejects(makeIceConfiguration(env,async()=>new Response(null,{status:503})));
});

test('coturn credentials are expiring HMACs without user ID; local direct mode explicit', async () => {
  const result=await makeIceConfiguration({VERO_TURN_PROVIDER:'coturn',VERO_TURN_URLS:'turn:example.test, turns:example.test:443',VERO_TURN_SECRET:'test-secret'},fetch,1000);
  const server=result.iceServers[0];
  assert.match(server.username,/^3601:[0-9a-f-]{36}$/);
  assert.equal(server.credential,createHmac('sha1','test-secret').update(server.username).digest('base64'));
  assert.equal(result.iceTransportPolicy,'relay');
  assert.equal((await makeIceConfiguration({NODE_ENV:'development',VERO_ALLOW_DIRECT_VIDEO_IN_DEV:'true'})).iceTransportPolicy,'all');
});

test('room identifiers validated', () => {
  assert.ok(validVideoRoom('123'));
  assert.ok(validVideoRoom('live:10000000-0000-4000-8000-000000000001'));
  assert.ok(validVideoRoom('10000000-0000-4000-8000-000000000001'));
  for(const bad of [null,{},'../','live:','a'.repeat(100)]) assert.equal(validVideoRoom(bad),false);
});

test('diagnostics only report candidate types and RTT, not addresses', async () => {
  const { summarizeIceStats } = await importTs('../src/lib/video/diagnostics.ts');
  const stats=new Map([
    ['transport',{type:'transport',selectedCandidatePairId:'p'}],
    ['p',{type:'candidate-pair',state:'succeeded',localCandidateId:'l',remoteCandidateId:'r',currentRoundTripTime:0.042}],
    ['l',{type:'local-candidate',candidateType:'relay',address:'192.0.2.1'}],
    ['r',{type:'remote-candidate',candidateType:'relay',address:'192.0.2.2'}],
  ]);
  assert.deepEqual(summarizeIceStats(stats),{local:'relay',remote:'relay',rttMs:42});
  assert.equal(summarizeIceStats(new Map()),null);
});
