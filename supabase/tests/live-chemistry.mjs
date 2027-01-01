import assert from 'node:assert/strict';

export async function testChemistry({db,scalar,role,a,b,outsider}) {
  const ta='31000000-0000-4000-8000-000000000001';
  const tb='31000000-0000-4000-8000-000000000002';
  const token='31000000-0000-4000-8000-000000000003';
  const queue=(ticket,action)=>scalar(`SELECT vero_live_queue('${ticket}','${action}','${action==='accept'?(ticket===ta?'participants-confirmed:1:2':'participants-confirmed:2:1'):''}')`);
  const signal=(room,action,extra='')=>scalar(`SELECT vero_video_signal('${room}','${action}'${extra})`);
  const chemistry=(viewer,room,action)=>scalar(`SELECT vero_live_chemistry('${viewer}','${room}','${action}')`);
  const denied=async fn=>{
    await db.exec('SAVEPOINT expected_denial');
    try{await assert.rejects(fn(),{code:'42501'});}
    finally{await db.exec('ROLLBACK TO SAVEPOINT expected_denial; RELEASE SAVEPOINT expected_denial');}
  };
  await db.exec('RESET ROLE; BEGIN');
  try {
    await role('authenticated',a);
    assert.equal((await queue(ta,'join')).state,'waiting');
    await role('authenticated',b);
    const offer=await queue(tb,'join');
    const room=offer.room;
    await queue(tb,'accept');
    await role('authenticated',a);
    await queue(ta,'accept');
    await signal(room,'offer',`,'${token}','offer-sdp'`);
    await role('authenticated',b);
    await signal(room,'answer',`,'${token}','answer-sdp'`);
    await denied(()=>chemistry(b,room,'like'));
    await role('service_role');
    assert.equal((await chemistry(a,room,'like')).state,'unavailable');
    await denied(()=>chemistry(outsider,room,'poll'));
    await db.exec("RESET ROLE; UPDATE public.vero_video_calls SET answered_at=now()-interval '31 seconds'");
    await role('service_role');
    assert.equal((await chemistry(a,room,'poll')).state,'available');
    assert.equal((await chemistry(a,room,'like')).state,'waiting');
    assert.equal((await chemistry(b,room,'poll')).state,'available');
    const match=await chemistry(b,room,'like');
    assert.equal(match.state,'match');assert.ok(match.room);
    assert.deepEqual(await chemistry(a,room,'poll'),match);
    assert.deepEqual(await chemistry(b,room,'like'),match);
    await role('authenticated',a);
    assert.equal((await queue(ta,'poll')).state,'ready');
    assert.equal((await signal(room,'poll')).answer,'answer-sdp');
    const connected=await scalar("SELECT to_regclass('public.conversations') IS NOT NULL");
    if(connected)assert.ok(await scalar(`SELECT vero_room(${match.room})`));
    else assert.equal(Number(await scalar(`SELECT count(*) FROM connection_members WHERE connection_id='${match.room}'`)),2);
    assert.equal((await queue(ta,'block')).state,'ended');
    await role('authenticated',b);
    await denied(()=>signal(room,'poll'));
    if(connected)assert.equal(await scalar(`SELECT vero_room(${match.room})`),null);
    else assert.equal(Number(await scalar(`SELECT count(*) FROM connection_members WHERE connection_id='${match.room}'`)),0);
  } finally { await db.exec('ROLLBACK'); await db.exec('RESET ROLE'); }
}
