import assert from 'node:assert/strict';
export async function testPremium({db,scalar,role,a,b,outsider}) {
  const ta='60000000-0000-4000-8000-000000000001', tb='60000000-0000-4000-8000-000000000002';
  const queue=(token,action)=>scalar(`SELECT vero_live_queue('${token}','${action}','${action==='accept'?(token===ta?'participants-confirmed:1:2':'participants-confirmed:2:1'):''}')`);
  const status=()=>scalar('SELECT vero_plan_status()');
  async function denied(fn) {
    await db.exec('SAVEPOINT denial');
    try { await assert.rejects(fn(), {code:'42501'}); }
    finally { await db.exec('ROLLBACK TO SAVEPOINT denial; RELEASE SAVEPOINT denial'); }
  }
  await db.exec('RESET ROLE; BEGIN');
  try {
    await role('anon'); await denied(status);
    await role('authenticated',outsider); await denied(status);
    await role('authenticated',a);
    assert.equal((await status()).limit,50);
    await denied(()=>scalar(`SELECT vero_live_limit('${b}')`));
    await denied(()=>db.exec(`INSERT INTO vero_premium_entitlements VALUES ('${a}',now()+interval '30 days')`));
    await denied(()=>db.exec(`INSERT INTO vero_live_usage VALUES ('${a}',current_date,0)`));
    await db.exec(`RESET ROLE; INSERT INTO vero_live_usage VALUES ('${a}',(now() AT TIME ZONE 'UTC')::date,49),('${b}',(now() AT TIME ZONE 'UTC')::date,49)`);
    await role('authenticated',a);
    assert.equal((await queue(ta,'join')).state,'waiting');
    assert.equal((await status()).remaining,1);
    await role('authenticated',b);
    assert.equal((await queue(tb,'join')).state,'offer');
    assert.equal((await status()).remaining,0);
    assert.equal((await queue(tb,'accept')).state,'offer');
    await role('authenticated',a);
    assert.equal((await queue(ta,'poll')).state,'offer');
    assert.equal((await queue(ta,'accept')).state,'ready');
    assert.equal((await status()).used,50,'poll and accept do not charge again');
    assert.equal((await queue(ta,'leave')).state,'ended');
    assert.equal((await queue(ta,'join')).state,'limit');
    await role('service_role');
    await db.exec(`INSERT INTO vero_premium_entitlements VALUES ('${a}',now()+interval '30 days')`);
    await role('authenticated',a);
    assert.equal((await status()).plan,'premium');
    assert.equal((await status()).limit,null);
    assert.equal((await status()).remaining,null);
    assert.equal((await queue(ta,'join')).state,'waiting');
    await role('authenticated',b);
    assert.equal((await queue(tb,'join')).state,'limit');
    await db.exec(`RESET ROLE; UPDATE vero_live_usage SET encounters=150 WHERE user_id='${a}'; UPDATE vero_live_usage SET encounters=49 WHERE user_id='${b}'`);
    await role('authenticated',a);
    assert.equal((await queue(ta,'poll')).state,'waiting');
    await role('authenticated',b);
    assert.equal((await queue(tb,'join')).state,'offer');
    await role('authenticated',a);
    assert.equal((await status()).used,151);
    assert.equal((await queue(ta,'leave')).state,'ended');
    await db.exec(`RESET ROLE; UPDATE vero_live_usage SET usage_day=(now() AT TIME ZONE 'UTC')::date-1 WHERE user_id='${a}'`);
    await role('authenticated',a);
    assert.equal((await status()).used,0);
    assert.equal((await status()).remaining,null);
    await role('service_role');
    await db.exec(`UPDATE vero_premium_entitlements SET active_until=now()-interval '1 second' WHERE user_id='${a}'`);
    await role('authenticated',a);
    assert.equal((await status()).limit,50);
    await db.exec(`RESET ROLE; UPDATE vero_live_usage SET usage_day=(now() AT TIME ZONE 'UTC')::date WHERE user_id='${a}'`);
    await role('authenticated',a);
    assert.equal((await status()).remaining,0);
    assert.equal((await queue(ta,'join')).state,'limit');
  } finally { await db.exec('ROLLBACK; RESET ROLE'); }
  console.log('Premium entitlement, private counters, quota, no double charge, expiry and UTC reset passed.');
}
