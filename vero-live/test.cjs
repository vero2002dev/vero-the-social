const {JSDOM}=require("jsdom"),fs=require("fs"),assert=require("node:assert/strict")
const wait=()=>new Promise(r=>setTimeout(r,60))
async function check(lang){
const dom=new JSDOM('<html lang="'+lang+'"><body><div id="app"></div></body></html>',{runScripts:"outside-only",url:'https://example.test'})
const w=dom.window,d=w.document
w.HTMLDialogElement.prototype.showModal=function(){this.open=true}
w.HTMLDialogElement.prototype.close=function(){this.open=false}
w.eval(fs.readFileSync('dist/app-'+lang+'.js','utf8'))
const click=async sel=>{assert.ok(d.querySelector(sel),lang+': '+sel);d.querySelector(sel).click();await wait()}
try{
await wait()
assert.match(d.body.textContent,/Maya/)
await click("aside button:last-child")
assert.match(d.body.textContent,/Emi/)
await click("nav .Live")
await click("aside button")
assert.ok(d.querySelector(".match"))
await click(".match .cta")
assert.ok(d.querySelector(".chat"))
await click(".room")
assert.equal(d.querySelectorAll(".filters .seg button").length,6)
await click('.filters .seg:nth-of-type(3) button')
assert.equal(d.querySelectorAll(".areas button").length,249)
await click(".filters .cta")
await click(".usernav")
console.log(lang,d.querySelector('.screen').textContent)
await click(".screen .cta")
assert.ok(d.querySelector('input[type=file]'))
}finally{w.close()}
}
;(async()=>{for(const lang of ['pt','en','es'])await check(lang)})()
