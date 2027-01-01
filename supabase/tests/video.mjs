import assert from 'node:assert/strict';

export async function testVideo({ db, scalar, role, a, b, outsider, room }) {
  const token = '20000000-0000-4000-8000-000000000099';
  const signal = (action, sdp = '') => scalar(
    `SELECT vero_video_signal('${room}', '${action}', '${token}', '${sdp}')`);
  await role('anon');
  await assert.rejects(scalar(`SELECT vero_turn_access('${room}')`), {code:'42501'});
  await role('authenticated', outsider);
  assert.equal(await scalar(`SELECT vero_turn_access('${room}')`),'denied');
  await role('authenticated', a);
  assert.equal(await scalar("SELECT vero_turn_access('invalid')"),'denied');
  await db.exec('RESET ROLE; DELETE FROM public.vero_turn_issuance');
  await role('authenticated', a);
  for(let i=0;i<8;i++) assert.equal(await scalar(`SELECT vero_turn_access('${room}')`),'allowed');
  assert.equal(await scalar(`SELECT vero_turn_access('${room}')`),'limited');
  if(await scalar("SELECT has_table_privilege('public.vero_turn_issuance','SELECT')")) {
    assert.equal(Number(await scalar('SELECT count(*) FROM public.vero_turn_issuance')),0);
  } else await assert.rejects(scalar('SELECT count(*) FROM public.vero_turn_issuance'),{code:'42501'});
  await assert.rejects(db.exec(`INSERT INTO public.vero_turn_issuance VALUES('${a}',now(),1)`),{code:'42501'});
  await db.exec(`RESET ROLE; UPDATE public.vero_turn_issuance SET window_start=now()-interval '2 minutes' WHERE user_id='${a}'`);
  await role('authenticated', a);
  assert.equal(await scalar(`SELECT vero_turn_access('${room}')`),'allowed');
  await db.exec(`INSERT INTO storage.objects(bucket_id,name) VALUES ('vero-intros','${a}')`);
  await role('authenticated', b);
  assert.equal(await scalar(`SELECT vero_has_intro('${a}')`), true);
  await assert.rejects(db.exec(`INSERT INTO storage.objects VALUES ('vero-intros','${outsider}')`));
  assert.equal((await signal('offer', 'offer-sdp')).outgoing, true);
  await assert.rejects(signal('answer', 'self-answer'));
  await role('authenticated', outsider);
  await assert.rejects(signal('poll'), { code: '42501' });
  await role('authenticated', a);
  assert.equal((await signal('poll')).outgoing, false);
  await signal('end'); // decline
  assert.equal(await signal('poll'), null);
  await signal('offer', 'second-offer');
  await role('authenticated', b);
  await assert.rejects(signal('offer', 'collision'));
  assert.equal((await signal('answer', 'answer-sdp')).answer, 'answer-sdp');
  await role('authenticated', a);
  assert.equal((await signal('poll')).answer, 'answer-sdp');
}
