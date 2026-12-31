import assert from 'node:assert/strict';

export async function testLive({ db, scalar, role, a, b, outsider }) {
  const ta='30000000-0000-4000-8000-000000000001';
  const tb='30000000-0000-4000-8000-000000000002';
  const tx='30000000-0000-4000-8000-000000000003';
  const callToken='30000000-0000-4000-8000-000000000004';
  const queue=(ticket, action, reason='')=>scalar(`SELECT vero_live_queue('${ticket}','${action}','${reason}')`);
  const signal=(room,action,extra='')=>scalar(`SELECT vero_video_signal('${room}','${action}'${extra})`);

  await role('authenticated', outsider);
  await assert.rejects(queue(tx,'join'), {code:'42501'});
  await role('authenticated', a);
  assert.equal((await queue(ta,'join')).state,'waiting');
  assert.equal((await queue(tx,'join')).state,'busy');
  if (await scalar("SELECT has_table_privilege('public.vero_live_presence','SELECT')")) {
    assert.equal(Number(await scalar('SELECT count(*) FROM vero_live_presence')),0);
  } else await assert.rejects(scalar('SELECT count(*) FROM vero_live_presence'), {code:'42501'});
  await role('authenticated', b);
  const offer=await queue(tb,'join');
  assert.equal(offer.state,'offer');
  assert.equal(offer.initiator,false);
  const room=offer.room;
  assert.equal(await scalar(`SELECT vero_turn_access('${room}')`),'denied');
  assert.match(room,/^live:/);
  await assert.rejects(signal(room,'poll'), {code:'42501'});
  assert.equal(offer.own_count,2); assert.equal(offer.peer_count,1);
  assert.equal((await queue(tb,'accept')).accepted,false,'group consent cannot be omitted');
  assert.equal((await queue(tb,'accept','participants-confirmed:1:2')).accepted,false,'reverse dynamic rejected');
  assert.equal((await queue(tb,'accept','participants-confirmed:2:1')).accepted,true);
  await assert.rejects(signal(room,'offer',`,'${callToken}','sdp'`), {code:'42501'});
  await role('authenticated', a);
  const received=await queue(ta,'poll');
  assert.equal(received.room,room);
  assert.equal(received.state,'offer');
  assert.equal(received.own_count,1); assert.equal(received.peer_count,2);
  assert.equal((await queue(ta,'accept')).accepted,false);
  assert.equal((await queue(ta,'accept','participants-confirmed:1:2')).state,'ready');
  assert.equal(await scalar(`SELECT vero_turn_access('${room}')`),'allowed');
  assert.equal((await signal(room,'offer',`,'${callToken}','offer-sdp'`)).outgoing,true);
  await role('authenticated', outsider);
  await assert.rejects(signal(room,'poll'), {code:'42501'});
  await role('authenticated', b);
  assert.equal((await queue(tb,'poll')).state,'ready');
  assert.equal((await signal(room,'answer',`,'${callToken}','answer-sdp'`)).answer,'answer-sdp');
  assert.equal((await queue(tb,'leave')).state,'ended');
  assert.equal(await scalar(`SELECT vero_turn_access('${room}')`),'denied');
  await assert.rejects(signal(room,'poll'), {code:'42501'});
  await role('authenticated', a);
  assert.equal((await queue(ta,'poll')).state,'ended');
  assert.equal((await queue(ta,'join')).state,'waiting');
  await role('authenticated', b);
  assert.equal((await queue(tb,'join')).state,'offer');
  assert.equal((await queue(tb,'pass')).state,'ended');
  await role('authenticated', a);
  assert.equal((await queue(ta,'join')).state,'waiting');
  await role('authenticated', b);
  assert.equal((await queue(tb,'join')).state,'waiting');
  await role('service_role');
  await db.exec("RESET ROLE; DELETE FROM public.vero_live_exclusions; UPDATE public.vero_live_presence SET lease_until=now()-interval '1 second'");
  await role('authenticated', a);
  assert.equal((await queue(ta,'poll')).state,'ended');
  assert.equal((await queue(ta,'join')).state,'waiting');
  await role('authenticated', b);
  const second=await queue(tb,'join');
  assert.equal(second.state,'offer');
  await assert.rejects(queue(tb,'report',''), /Invalid report/);
  assert.equal((await queue(tb,'block')).state,'ended');
  await role('authenticated', a);
  assert.equal((await queue(ta,'join')).state,'waiting');
  await role('authenticated', b);
  assert.equal((await queue(tb,'join')).state,'waiting');
  await db.exec("RESET ROLE; DELETE FROM public.vero_live_exclusions; DELETE FROM public.vero_live_presence;" +
    (await scalar("SELECT to_regclass('public.blocks') IS NOT NULL") ? " DELETE FROM public.blocks;" : ""));
  await role('authenticated', a);
  assert.equal((await queue(ta,'join')).state,'waiting');
  await role('authenticated', b);
  const third=await queue(tb,'join');
  assert.equal(third.state,'offer');
  await db.exec("RESET ROLE; UPDATE public.vero_live_presence SET accept_until=now()-interval '1 second'");
  await role('authenticated', a);
  assert.equal((await queue(ta,'accept')).state,'ended');
  assert.equal((await queue(ta,'join')).state,'waiting');
  await role('authenticated', b);
  assert.equal((await queue(tb,'join')).state,'offer');
  assert.equal((await queue(tb,'report','Abuse in Live')).state,'ended');
  await role('authenticated', a);
  assert.equal((await queue(ta,'join')).state,'waiting');
  await role('authenticated', b);
  assert.equal((await queue(tb,'join')).state,'waiting');
  await role('service_role');
  await db.exec('RESET ROLE');
  assert.equal(Number(await scalar("SELECT count(*) FROM public.reports WHERE reason='Abuse in Live'")),1);
  await db.exec("DELETE FROM public.reports WHERE reason='Abuse in Live'");
  // Reset only the test fixture so the subsequent existing app match tests remain independent.
  await db.exec("RESET ROLE; DELETE FROM public.vero_live_exclusions; DELETE FROM public.vero_live_presence;" +
    (await scalar("SELECT to_regclass('public.blocks') IS NOT NULL") ? " DELETE FROM public.blocks;" : ""));
  // Exercise all four views without changing any real account; roll back fixture changes.
  await db.exec('RESET ROLE; BEGIN');
  try {
    for (const [aKind,bKind,own,peer] of [['single','single',1,1],['couple','couple',2,2]]) {
      await role('service_role');
      const connected = await scalar("SELECT to_regclass('public.conversations') IS NOT NULL");
      const profileFields=kind=>connected ? `profile_type='${kind}'` : `profile_type='${kind}', display_name=${kind==='single'?"'Test individual'":'NULL'}, couple_name=${kind==='couple'?"'Test couple'":'NULL'}`;
      await db.exec(`UPDATE profiles SET ${profileFields(aKind)} WHERE id='${a}'; UPDATE profiles SET ${profileFields(bKind)} WHERE id='${b}'`);
      await role('authenticated',a);
      assert.equal((await queue(ta,'join')).state,'waiting');
      await role('authenticated',b);
      const invite=await queue(tb,'join');
      assert.equal(invite.own_count,peer); assert.equal(invite.peer_count,own);
      assert.equal(await scalar(`SELECT vero_turn_access('${invite.room}')`),'denied');
      if (own===2) assert.equal((await queue(tb,'accept')).accepted,false);
      assert.equal((await queue(tb,'accept',`participants-confirmed:${peer}:${own}`)).accepted,true);
      await role('authenticated',a);
      assert.equal((await queue(ta,'poll')).own_count,own);
      assert.equal((await queue(ta,'accept',`participants-confirmed:${own}:${peer}`)).state,'ready');
      assert.equal(await scalar(`SELECT vero_turn_access('${invite.room}')`),'allowed');
      assert.equal((await queue(ta,'leave')).state,'ended');
    }
  } finally { await db.exec('ROLLBACK; RESET ROLE'); }
  console.log('Live participant counts: 1:1, 1:2, 2:1, 2:2, explicit consent and TURN gate passed.');

}
