import assert from 'node:assert/strict';

export async function testSecurity({db,scalar,role,a,b,outsider,connected}) {
  await db.exec('RESET ROLE; BEGIN');
  async function denied(fn) {
    await db.exec('SAVEPOINT denial');
    try { await assert.rejects(fn(), {code:'42501'}); }
    finally { await db.exec('ROLLBACK TO SAVEPOINT denial; RELEASE SAVEPOINT denial'); }
  }
  try {
    // Simulate a permissive policy accidentally applying to every bucket.
    await db.exec(`GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO anon;
      CREATE POLICY qa_permissive ON storage.objects FOR ALL TO anon,authenticated USING (true) WITH CHECK (true);
      INSERT INTO storage.objects(bucket_id,name) VALUES ('vero-intros','${a}'),('vero-intros','invalid-name'),('qa-public','unrelated');`);
    await role('anon');
    assert.equal(await scalar("SELECT count(*)::int FROM storage.objects WHERE bucket_id='vero-intros'"),0);
    assert.equal(await scalar("SELECT count(*)::int FROM storage.objects WHERE bucket_id='qa-public'"),1);
    await denied(()=>scalar(`SELECT vero_intro_visible('${a}')`));
    await denied(()=>db.exec(`INSERT INTO storage.objects VALUES ('vero-intros','${b}')`));
    if(connected) {
      await denied(()=>scalar(`SELECT _is_admin('${a}')`));
      await denied(()=>scalar(`SELECT _is_banned('${a}')`));
      await denied(()=>scalar(`SELECT _is_blocked('${a}','${b}')`));
      await denied(()=>scalar(`SELECT _can_access_conversation(1,'${a}')`));
    }
    await role('authenticated',a);
    assert.equal(await scalar("SELECT count(*)::int FROM storage.objects WHERE bucket_id='vero-intros'"),1,'owner sees only valid intro');
    await denied(()=>scalar("SELECT vero_video_peer('1')"));
    if(connected) {
      await denied(()=>scalar(`SELECT _is_admin('${a}')`));
      await denied(()=>scalar(`SELECT _is_banned('${a}')`));
      await denied(()=>scalar(`SELECT _is_blocked('${a}','${b}')`));
      assert.equal(await scalar(`SELECT _can_access_conversation(1,'${b}')`),false);
    }
    await role('authenticated',outsider);
    assert.equal(await scalar("SELECT count(*)::int FROM storage.objects WHERE bucket_id='vero-intros'"),0);
  } finally { await db.exec('ROLLBACK; RESET ROLE'); }
  console.log('Security: public storage policies cannot expose intros, private lookups denied, verified owner preserved.');
}
