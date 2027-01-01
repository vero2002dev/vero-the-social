const {JSDOM}=require('jsdom'),assert=require('node:assert/strict'),fs=require('fs')
const wait=()=>new Promise(r=>setTimeout(r,90))
async function test(lang,admin=false){
const dom=new JSDOM(fs.readFileSync('dist/account.html','utf8'),{url:'https://example.test/account.html?lang='+lang,runScripts:'outside-only'})
const w=dom.window,d=w.document
const calls=[]
Object.assign(w,{Request,Response,Headers,TextEncoder,TextDecoder,AbortController,structuredClone})
let requested=false,accepting=true
w.fetch=async (url,options)=>{
 const u=new URL(url)
 calls.push(u.pathname)
 assert.ok(u.hostname==='vero.invalid')
 if(u.pathname==='/auth/v1/token')return Response.json({access_token:'test',expires_in:3600,refresh_token:'dummy',token_type:'bearer',user:{id:'test',email:'tester@example.test'}})
 if(u.pathname==='/rest/v1/rpc/vero_live_set_intake'){
 const body=JSON.parse(options.body);assert.ok(admin);assert.equal(body.expected,accepting);accepting=body.accepting_new
 return Response.json({admin,available:true,accepting,overview:{profiles:5}})
 }
 if(u.pathname==='/rest/v1/rpc/vero_live_status'){
 if(admin)return Response.json({admin,available:true,accepting,overview:{profiles:5}})
 const req=JSON.parse(options.body)
 if(req.request_access!==null)requested=req.request_access
 return Response.json({available:true,verified:false,terms:true,adult:false,requested,eligible:false})
 }
 throw Error(u.pathname)
}
try{
 w.eval(fs.readFileSync('dist/account.js','utf8'));await wait()
 d.querySelector('input[type=email]').value='tester@example.test'
 d.querySelector('input[type=password]').value='dummy'
 d.querySelector('form button.cta').click();await wait()
 if(admin){
 assert.equal(d.querySelectorAll('.criterion').length,0)
 assert.equal(d.querySelectorAll('.stats div').length,6)
 for(const target of [false,true]){
 d.querySelector('.manager .btn').click();await wait();assert.notEqual(accepting,target)
 d.querySelector('.manager .cta').click();await wait();assert.equal(accepting,target)
 }
 console.log(lang,'mock admin dashboard and intake toggle passed');return
 }
 assert.equal(d.querySelectorAll('.criterion').length,5,d.body.textContent)
 d.querySelector('.cta').click();await wait();assert.ok(requested)
 d.querySelector('.btn').click();await wait();assert.ok(!requested)
 assert.equal(w.localStorage.length,0);assert.equal(calls.length,4)
 console.log(lang,'mock login, status, opt-in and withdrawal passed')
}finally{w.close()}
}
;(async()=>{for(const lang of ['pt','en','es']){await test(lang);await test(lang,true)}})()
