import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=(await readFile(new URL('../app/api/admin/owner-mail-preflight/route.js',import.meta.url),'utf8')).replace(/^import .*;$/gm,'').replace(/^export /gm,'');
const url='https://example.invalid/api/admin/owner-mail-preflight';
const env={OWNER_MAIL_PREFLIGHT_ENABLED:'true',ADMIN_RECOVERY_EMAIL:'my-owner@example.invalid',RESEND_FROM_EMAIL:'verified-from@example.invalid',OWNER_MAIL_REVIEWED_RECIPIENT:'my-owner@example.invalid',OWNER_MAIL_REVIEWED_SENDER:'verified-from@example.invalid',RESEND_API_KEY:'fake-secret-never-echo'};
const get=(options={})=>new Function('requireAdmin','checkRateLimit','process','fetch',source+';return GET;')(
 async()=>options.denied?new Response('',{status:401}):null,()=>options.limit?new Response('',{status:429}):null,
 {env:options.env??env},()=>assert.fail('no network'));
test('owner mail preflight requires auth, opt-in and no scope selector',async()=>{
 for(const [o,s,suffix] of [[{denied:true},401,''],[{env:{}},404,''],[{limit:true},429,''],[{},400,'?to=other']]){
  const r=await get(o)(new Request(url+suffix));
  assert.equal(r.status,s);assert.match(r.headers.get('cache-control'),/private.*no-store/);
 }
});
test('owner mail preflight exposes only config match booleans, never sends or echoes values',async()=>{
 for(const [configurationMatched,e] of [[true,env],[false,{...env,OWNER_MAIL_REVIEWED_SENDER:'other@example.invalid'}],[false,{...env,RESEND_API_KEY:''}]]){
  const r=await get({env:e})(new Request(url));const body=await r.text();const json=JSON.parse(body);
  assert.equal(json.configurationMatched,configurationMatched);
  assert.equal(json.providerContacted,false);
  assert.equal(Object.values(json).every(v=>typeof v==='boolean'),true);
  assert.doesNotMatch(body,/example\.invalid|fake-secret/);
 }
});
