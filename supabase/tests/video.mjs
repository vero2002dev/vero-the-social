import assert from 'node:assert/strict';

export async function testVideo({ db, scalar, role, a, b, outsider, room }) {
  const token = '20000000-0000-4000-8000-000000000099';
  const signal = (action, sdp = '') => scalar(
    `SELECT vero_video_signal('${room}', '${action}', '${token}', '${sdp}')`);
  await role('authenticated', a);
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
