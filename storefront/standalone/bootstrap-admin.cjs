'use strict';
// Run by the customer only. Never updates or resets an existing account.
const {Pool}=require('pg');
const {hashPassword}=require('./sessions.cjs');
(async()=>{
 const {DATABASE_URL,STORE_SLUG,STORE_ADMIN_USERNAME,STORE_ADMIN_PASSWORD}=process.env;
 if(!DATABASE_URL||!STORE_SLUG||!STORE_ADMIN_USERNAME||!STORE_ADMIN_PASSWORD)throw Error('Customer database, store slug, username and password required');
 if(!/^[a-zA-Z0-9._@-]{3,120}$/.test(STORE_ADMIN_USERNAME))throw Error('Invalid username');
 const hash=await hashPassword(STORE_ADMIN_PASSWORD);
 const db=new Pool({connectionString:DATABASE_URL});
 try{
 const row=(await db.query('INSERT INTO store_admin_accounts(store_id,username,password_hash) SELECT id,$2,$3 FROM stores WHERE slug=$1 ON CONFLICT DO NOTHING RETURNING username',[STORE_SLUG,STORE_ADMIN_USERNAME,hash])).rows[0];
 if(!row)throw Error('Store missing or account exists; no changes made');
 console.log('Customer-owned admin created');
 }finally{await db.end();}
})().catch(()=>{console.error('Admin bootstrap failed; existing accounts are preserved');process.exitCode=1;});
