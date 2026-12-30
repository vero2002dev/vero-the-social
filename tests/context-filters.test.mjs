import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const code=ts.transpileModule(readFileSync(new URL('../src/app/app/filters/actions.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText;
const regions=JSON.parse(readFileSync(new URL('../vero-live/regions.json',import.meta.url),'utf8'));
const valid=()=>{const f=new FormData();for(const [k,v] of Object.entries({want_kind:'all',want_gender:'woman',age_min:'18',age_max:'45',region:'countries',countries:'PT'}))f.set(k,v);return f;};
function mock({current={country:'PT',city:'Lisboa'},verified=true,user={id:'owner'},writeError=null}={}){
 const writes=[];
 const db={auth:{getUser:async()=>({data:{user}})},rpc:async()=>({data:verified}),from:()=>({
  select:()=>({eq:()=>({maybeSingle:async()=>({data:current,error:null})})}),
  update:values=>{writes.push(['update',values]);return {eq:(column,id)=>{assert.equal(id,'owner');return {select:()=>({single:async()=>({error:writeError})})}}}},
  insert:async values=>{writes.push(['insert',values]);return {error:writeError}}
 })};
 const exports={};
 vm.runInNewContext(code,{exports,require:path=>{
  if(path==='next/navigation')return {redirect:path=>{throw new Error('redirect:'+path)}};
  if(path.includes('supabase/server'))return {createClient:async()=>db};
  if(path.includes('schema-mode'))return {usesConnectedSchema:()=>true};
  if(path.endsWith('regions.json'))return regions;
  throw new Error(path);
 }});
 return {save:exports.saveContextFilters,writes};
}
test('context filter update preserves profile data and targets authenticated account',async()=>{
 const {save,writes}=mock();const f=valid();f.set('birth_date','2000-01-01');f.set('user_id','other');
 assert.equal((await save(null,f)).status,'saved');
 assert.equal(writes.length,1);const [kind,values]=writes[0];assert.equal(kind,'update');
 assert.equal(values.age_min,18);assert.equal(values.want_gender,'woman');assert.equal(values.countries[0],'PT');
 for(const key of ['user_id','birth_date','country','city'])assert.equal(Object.hasOwn(values,key),false);
});
test('new settings insert uses authenticated owner and leaves private metadata untouched',async()=>{
 const {save,writes}=mock({current:null});assert.equal((await save(null,valid())).status,'saved');
 assert.equal(writes[0][0],'insert');assert.equal(writes[0][1].user_id,'owner');assert.equal(Object.hasOwn(writes[0][1],'birth_date'),false);
});
test('reject invalid age, country, region, empty selection or city without metadata',async()=>{
 for(const [key,value] of [['age_min','17'],['age_max','16'],['age_min','46'],['countries','XX'],['region','other'],['want_kind','fake'],['want_gender','fake']]){
  const {save,writes}=mock();const f=valid();f.set(key,value);assert.equal((await save(null,f)).status,'invalid');assert.equal(writes.length,0);
 }
 const f=valid();f.delete('countries');const {save,writes}=mock({current:null});assert.equal((await save(null,f)).status,'invalid');f.set('region','city');assert.equal((await save(null,f)).status,'invalid');assert.equal(writes.length,0);
});
test('reject unverified or unauthenticated access and expose only generic write failure',async()=>{
 await assert.rejects(mock({verified:false}).save(null,valid()),/redirect:\/verification\/required/);
 await assert.rejects(mock({user:null}).save(null,valid()),/redirect:\/auth\/login/);
 assert.equal((await mock({writeError:{code:'23514'}}).save(null,valid())).status,'invalid');
 assert.equal((await mock({writeError:{code:'42501'}}).save(null,valid())).status,'error');
});
