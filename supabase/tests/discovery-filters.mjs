import assert from 'node:assert/strict';

export async function testDiscoveryFilters({db,scalar,role,a,b,outsider,connected}) {
  const qa='41000000-0000-4000-8000-000000000001';
  const qb='41000000-0000-4000-8000-000000000002';
  const count=()=>scalar(connected?'SELECT count(*)::int FROM vero_connections()':'SELECT count(*)::int FROM get_candidates(10)');
  const queue=(token,action)=>scalar(`SELECT vero_live_queue('${token}','${action}')`);
  async function denied(fn,code='42501'){
    await db.exec('SAVEPOINT denial');
    try{await assert.rejects(fn(),{code});}
    finally{await db.exec('ROLLBACK TO SAVEPOINT denial; RELEASE SAVEPOINT denial');}
  }
  await db.exec('RESET ROLE; BEGIN');
  try{
    if(connected)await db.exec(`UPDATE profiles SET vero_discoverable=true WHERE id IN ('${a}','${b}')`);
    await role('anon');
    await denied(()=>scalar('SELECT count(*) FROM vero_discovery_settings'));
    await role('authenticated',outsider);
    await denied(()=>db.exec(`INSERT INTO vero_discovery_settings(user_id) VALUES('${outsider}')`));
    await role('authenticated',a);
    await denied(()=>scalar(`SELECT vero_discovery_accepts('${a}','${b}')`));
    await denied(()=>db.exec(`INSERT INTO vero_discovery_settings(user_id) VALUES('${b}')`));
    await denied(()=>db.exec(`INSERT INTO vero_discovery_settings(user_id,birth_date) VALUES('${a}',current_date-interval '17 years')`),'23514');
    await db.exec(`INSERT INTO vero_discovery_settings(user_id,birth_date,gender,country,city,want_kind,want_gender,age_min,age_max,region,countries)
      VALUES('${a}',current_date-interval '35 years','man','PT','Lisboa','couple','woman',25,45,'countries',ARRAY['PT'])`);
    assert.equal(await count(),0,'unknown age/gender/location never satisfy a restricted filter');
    await role('authenticated',b);
    await db.exec(`INSERT INTO vero_discovery_settings(user_id,birth_date,gender,country,city,want_kind)
      VALUES('${b}',current_date-interval '32 years','woman','PT','Porto','couple')`);
    assert.equal(await scalar(`SELECT count(*)::int FROM vero_discovery_settings WHERE user_id='${a}'`),0);
    await role('authenticated',a);
    assert.equal(await scalar(`SELECT count(*)::int FROM vero_discovery_settings WHERE user_id='${b}'`),0);
    assert.equal(await count(),1,'country, age, gender and couple type match');
    await db.exec(`UPDATE vero_discovery_settings SET age_min=40 WHERE user_id='${a}'`);
    assert.equal(await count(),0);
    await db.exec(`UPDATE vero_discovery_settings SET age_min=25,want_gender='man' WHERE user_id='${a}'`);
    assert.equal(await count(),0);
    await db.exec(`UPDATE vero_discovery_settings SET want_gender='woman',region='city' WHERE user_id='${a}'`);
    assert.equal(await count(),0,'same country but wrong city');
    await role('authenticated',b);
    await db.exec(`UPDATE vero_discovery_settings SET city='lisboa' WHERE user_id='${b}'`);
    await role('authenticated',a);
    assert.equal(await count(),1);
    await denied(()=>db.exec(`UPDATE vero_discovery_settings SET countries=ARRAY['ZZ'] WHERE user_id='${a}'`),'23514');
    assert.equal((await queue(qa,'join')).state,'waiting');
    await role('authenticated',b);
    assert.equal((await queue(qb,'join')).state,'waiting','Live respects both participants, not just viewer');
    await db.exec(`UPDATE vero_discovery_settings SET want_kind='single' WHERE user_id='${b}'`);
    await role('authenticated',a);
    assert.equal((await queue(qa,'poll')).state,'offer','mutually compatible Live users pair');
  }finally{await db.exec('ROLLBACK');await db.exec('RESET ROLE');}
}
