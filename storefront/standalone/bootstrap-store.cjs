'use strict';
const {transaction}=require('./orders.cjs');
const {hashPassword}=require('./sessions.cjs');
async function bootstrap(db,{slug,name,username,password,confirm}){
 if(confirm!=='CREATE_EMPTY_CUSTOMER_STORE'||!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)||typeof name!=='string'||!name.trim()||name.length>200||!/^[a-zA-Z0-9._@-]{3,120}$/.test(username))throw Error('Invalid or unconfirmed store bootstrap');
 const hash=await hashPassword(password);
 return transaction(db,async tx=>{
 await tx.query('LOCK TABLE stores IN ACCESS EXCLUSIVE MODE');
 if((await tx.query('SELECT count(*)::int AS n FROM stores')).rows[0].n!==0)throw Error('Customer database is not empty');
 const row=(await tx.query('INSERT INTO stores(name,slug) VALUES($1,$2) RETURNING id',[name.trim(),slug])).rows[0];
 await tx.query('INSERT INTO store_admin_accounts(store_id,username,password_hash) VALUES($1,$2,$3)',[row.id,username,hash]);
 return row.id;
 });
}
if(require.main===module)(async()=>{
 const {Pool}=require('pg');
 const {DATABASE_URL,STORE_SLUG,STORE_NAME,STORE_ADMIN_USERNAME,STORE_ADMIN_PASSWORD,STORE_BOOTSTRAP_CONFIRM}=process.env;
 if(!DATABASE_URL)throw Error('Customer database required');
 const db=new Pool({connectionString:DATABASE_URL});
 try{await bootstrap(db,{slug:STORE_SLUG,name:STORE_NAME,username:STORE_ADMIN_USERNAME,password:STORE_ADMIN_PASSWORD,confirm:STORE_BOOTSTRAP_CONFIRM});console.log('Empty customer store provisioned');}finally{await db.end();}
})().catch(()=>{console.error('Bootstrap rejected; existing data and accounts are preserved');process.exitCode=1;});
module.exports={bootstrap};
