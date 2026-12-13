import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
const source=(await fs.readFile(new URL('../lib/pilot-access.js',import.meta.url),'utf8')).replace(/^import .*;$/gm,'').replace(/export /g,'');
let pilot=null,queries=[],failAudit=false,readError=null,schemaCalls=0;
const p={connect:async()=>p,release(){},async query(sql,a){queries.push(sql);if(sql.startsWith('SELECT')){if(readError)throw readError;assert.match(sql,/revoked_at IS NULL AND expires_at>NOW\(\)/);return {rows:pilot?[pilot]:[]}}if(sql.includes('INSERT INTO client_activity')){assert.ok(a[3]);if(failAudit)throw Error('audit-failed')}return {rows:[]}}};
const {customerAccess,grantPilot}=new Function('crypto','databasePool','getDatabaseUrl','initializeSchema',source+';return {customerAccess,grantPilot}')(crypto,()=>p,()=>'',async()=>{schemaCalls++});
test('unpaid customer requires active pilot; revoked/expired pilot is denied',async()=>{const a={client:{id:'client',status:'active'},payments:[]};assert.equal((await customerAccess(a)).allowed,false);pilot={email:'owner@example.com',expiresAt:'2026-11-01'};assert.equal((await customerAccess(a)).kind,'pilot');pilot=null;assert.equal((await customerAccess(a)).allowed,false);assert.equal((await customerAccess({...a,payments:[{status:'paid'}]})).kind,'paid');assert.equal((await customerAccess({...a,client:{id:'client',status:'payment-review'},payments:[{status:'paid'}]})).allowed,false)});
test('pilot access reads without provisioning and denies access before the table exists',async()=>{
 const account={client:{id:'client'},payments:[]};
 const before=schemaCalls;
 try{
  readError=Object.assign(new Error('missing relation'),{code:'42P01'});
  assert.deepEqual(await customerAccess(account),{allowed:false});
  readError=Object.assign(new Error('database unavailable'),{code:'08006'});
  await assert.rejects(customerAccess(account),/database unavailable/);
  assert.equal(schemaCalls,before);
 }finally{readError=null}
});
test('pilot grant audits atomically without writing payments and validates limits',async()=>{queries=[];await grantPilot('client','owner@example.com',7,'Free analysis pilot');assert.ok(queries.includes('COMMIT'));assert.ok(!queries.some(s=>/INSERT INTO payments|UPDATE payments/.test(s)));failAudit=true;await assert.rejects(grantPilot('client','owner@example.com',7,'Free analysis pilot'),/audit-failed/);assert.ok(queries.includes('ROLLBACK'));await assert.rejects(grantPilot('client','owner@example.com',31,'Free analysis pilot'),/invalid-pilot/)});

// Regression guard: an explicitly granted pilot must reach the same report
// UI that the server-side customerAccess and PDF endpoint authorize.
test('pilot report UI is reachable and paid implementation actions stay hidden',async()=>{
 const gate=await fs.readFile(new URL('../components/CustomerPortalGate.js',import.meta.url),'utf8');
 const portal=await fs.readFile(new URL('../components/CustomerPortal.js',import.meta.url),'utf8');
 assert.match(gate,/account\?\.access\?\.kind==="pilot"\|\|unlocked/);
 assert.match(portal,/account\?\.access\?\.kind==="paid"/);
 assert.match(portal,/account\?\.access\?\.kind==="pilot"\?<StatusPill/);
});

test('payment review accounts cannot use an existing pilot grant', async()=>{
 pilot={email:'owner@example.com',expiresAt:'2099-01-01'};
 try {
  queries=[];
  const account={client:{id:'client',status:'payment-review'},payments:[]};
  assert.deepEqual(await customerAccess(account),{allowed:false});
  assert.deepEqual(queries,[]);
 } finally {
  pilot=null;
 }
});
