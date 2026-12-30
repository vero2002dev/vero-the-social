import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const code = ts.transpileModule(readFileSync(new URL('../src/lib/auth/email-link.ts', import.meta.url),'utf8'), {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}}).outputText;
const {parseEmailLink,emailLinkDestination}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const hash='a'.repeat(64);
test('signup and recovery use one-time fragment token and fixed internal destination',()=>{
 for (const [type,destination] of [['email','/app/live'],['recovery','/auth/reset-password']]) {
   assert.deepEqual(parseEmailLink('?type='+type, '#token_hash='+hash),{type,token_hash:hash});
   assert.equal(emailLinkDestination(type),destination);
 }
});
test('reject unsupported type, missing, duplicate, query-only and malformed token',()=>{
 for(const [search,fragment] of [['?type=invite','#token_hash='+hash],['?type=email&type=recovery','#token_hash='+hash],['?type=email&token_hash='+hash,''],['?type=email','#token_hash=x'],['?type=email','#token_hash='+hash+'&token_hash='+hash],['?type=email','#token_hash='+hash+'%0A']]) assert.equal(parseEmailLink(search,fragment),null);
});
