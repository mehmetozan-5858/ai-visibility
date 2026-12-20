import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {testDb} from './test-db.mjs';
import {bootstrap} from './bootstrap-store.cjs';
import {verifyPassword} from './sessions.cjs';
test('fresh owner bootstrap is atomic and cannot reset an existing account',async()=>{
 const db=await testDb();
 try{
 for(const f of ['001_store.sql','002_admin_orders.sql','003_buyer_checkout.sql','004_cart_identity.sql','005_commercial_mode.sql'])await db.exec(await readFile(new URL('./migrations/'+f,import.meta.url),'utf8'));
 const v={slug:'synthetic',name:'Synthetic',username:'owner',password:'synthetic-password-one',confirm:'CREATE_EMPTY_CUSTOMER_STORE'};
 await assert.rejects(bootstrap(db,{...v,confirm:''}));
 await bootstrap(db,v);
 await assert.rejects(bootstrap(db,{...v,password:'synthetic-password-two'}));
 const row=(await db.query('SELECT password_hash FROM store_admin_accounts')).rows[0];
 assert.equal(await verifyPassword(v.password,row.password_hash),true);
 assert.equal((await db.query('SELECT count(*)::int n FROM stores')).rows[0].n,1);
 }finally{await db.close();}
});
