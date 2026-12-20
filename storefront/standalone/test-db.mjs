// Test-only database factory. Never connects to a remote/customer database.
import {PGlite} from '@electric-sql/pglite';
import {Pool} from 'pg';
import {randomUUID} from 'node:crypto';
export async function testDb(){
 const ci=process.env.STOREFRONT_CI_PG_URL;
 if(!ci){
 const db=new PGlite();return {query:(...a)=>db.query(...a),exec:s=>db.exec(s),connect:async()=>({query:(...a)=>db.query(...a),release(){}}),close:()=>db.close()};
 }
 const u=new URL(ci);
 if(process.env.CI!=='true'||u.protocol!=='postgresql:'||u.hostname!=='127.0.0.1'||u.pathname!=='/storefront_ci'||u.search||u.hash)throw Error('Only isolated loopback CI PostgreSQL is allowed');
 const name='storefront_test_'+randomUUID().replaceAll('-','');
 const admin=new Pool({connectionString:ci});await admin.query('CREATE DATABASE '+name);
 u.pathname='/'+name;const pool=new Pool({connectionString:u.href});
 return {query:(...a)=>pool.query(...a),exec:s=>pool.query(s),connect:()=>pool.connect(),close:async()=>{
 // Never forcibly terminate a database session in CI. Allow normal socket teardown,
 // then report cleanup failure rather than masking a still-active connection.
 await pool.end();
 try{
 for(let i=0;;i++)try{await admin.query('DROP DATABASE '+name);break;}catch(e){
 if(e.code!=='55006'||i===4)throw e;
 await new Promise(r=>setTimeout(r,200*(i+1)));
 }
 }finally{await admin.end();}
 }};
}
