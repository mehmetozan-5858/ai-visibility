'use strict';
const {randomBytes,createCipheriv,createDecipheriv}=require('node:crypto');
const {writeFile,readFile,stat}=require('node:fs/promises');
const {transaction}=require('./orders.cjs');
const {mediaStore}=require('./media.cjs');
const LIMIT=64*1024*1024;
const TABLES=[
 ['stores','id','id name slug created_at'],
 ['store_members','store_id','store_id auth_subject role'],
 ['store_admin_accounts','store_id','store_id username password_hash'],
 ['storefront_products','client_id','id client_id title_de title_en description_de description_en price_cents currency published created_at updated_at'],
 ['storefront_variants','client_id','client_id product_id size stock'],
 ['storefront_images','client_id','id client_id product_id image_url alt_de alt_en position approved'],
 ['storefront_orders','store_id','id store_id request_id product_id size quantity unit_price_cents title_de title_en status tracking created_at'],
 ['store_buyers','store_id','id store_id username password_hash created_at email email_verified_at'],
 ['buyer_policy_snapshots','store_id','store_id version profile_json created_at'],
 ['buyer_orders','store_id','id store_id buyer_id request_id product_id size quantity unit_price_cents title_de title_en status stripe_session_id checkout_url payment_intent tracking refund_id refund_started_at created_at total_cents cart_checkout shipping_cents policy_version shipping_country payment_mode shipping_address_json'],
 ['buyer_order_lines','store_id','store_id order_id product_id size quantity unit_price_cents title_de title_en'],
 ['buyer_cart_items','store_id','store_id buyer_id product_id size quantity'],
 ['buyer_payment_events','store_id','event_id store_id order_id received_at'],
 ['store_commercial_activation','store_id','store_id account_id origin approved_profile_version activated_at']
];
const keyBuffer=key=>{if(typeof key!=='string'||!/^([a-f0-9]{64})$/i.test(key))throw Error('Require customer 256-bit hexadecimal backup key');return Buffer.from(key,'hex');};
function encrypt(data,key){
 const plain=Buffer.from(JSON.stringify(data));if(plain.length>LIMIT)throw Error('Backup exceeds pilot limit');
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',keyBuffer(key),iv);cipher.setAAD(Buffer.from('store-backup-v1'));
 const encrypted=Buffer.concat([cipher.update(plain),cipher.final()]);
 return Buffer.concat([Buffer.from('SBK1'),iv,cipher.getAuthTag(),encrypted]);
}
function decrypt(bytes,key){
 if(bytes.length>LIMIT+32||bytes.length<32||bytes.subarray(0,4).toString()!=='SBK1')throw Error('Invalid backup');
 const d=createDecipheriv('aes-256-gcm',keyBuffer(key),bytes.subarray(4,16));d.setAAD(Buffer.from('store-backup-v1'));d.setAuthTag(bytes.subarray(16,32));
 return JSON.parse(Buffer.concat([d.update(bytes.subarray(32)),d.final()]).toString());
}
async function backup(db,{slug,origin,mediaDirectory,file,key}){
 if(new URL(origin).origin!==origin)throw Error('Canonical origin required');
 keyBuffer(key);
 const data=await transaction(db,async tx=>{
 await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
 const store=(await tx.query('SELECT id FROM stores WHERE slug=$1',[slug])).rows[0];
 if(!store)throw Error('Store missing');
 const rows={};
 for(const [table,col,columns] of TABLES)rows[table]=(await tx.query('SELECT '+columns.replaceAll(' ',',')+' FROM '+table+' WHERE '+col+'=$1',[store.id])).rows;
 // Do not restore open provider sessions from a potentially out of date snapshot.
 if(rows.buyer_orders.some(o=>['reserved','checkout_open','refund_pending'].includes(o.status)))throw Error('Reconcile active payment orders before backup');
 const media={};
 for(const i of rows.storefront_images){
 const prefix=origin+'/media/';
 if(i.image_url.startsWith(prefix)){
 const id=i.image_url.slice(prefix.length);if(media[id])continue;
 if(!mediaDirectory)throw Error('Media directory required');
 const photo=await mediaStore(mediaDirectory).get(id);if(!photo)throw Error('Referenced image missing');
 media[id]=photo.bytes.toString('base64');
 }
 }
 return {version:3,slug,origin,rows,media};
 });
 await writeFile(file,encrypt(data,key),{flag:'wx',mode:0o600});
}
async function restore(db,{slug,origin,mediaDirectory,file,key,confirm}){
 if(confirm!=='RESTORE_EMPTY_CUSTOMER_DATABASE')throw Error('Explicit restore confirmation required');
 if((await stat(file)).size>LIMIT+32)throw Error('Backup exceeds pilot limit');
 const data=decrypt(await readFile(file),key);
 if(![1,2,3].includes(data.version)||data.slug!==slug||data.origin!==origin||data.rows?.stores?.length!==1||data.rows.stores[0].slug!==slug)throw Error('Wrong store or origin');
 if(data.version===1){
 data.rows.store_buyers=data.rows.store_buyers.map(b=>({...b,email:null,email_verified_at:null}));
 data.rows.buyer_order_lines=data.rows.buyer_orders.map(o=>({store_id:o.store_id,order_id:o.id,product_id:o.product_id,size:o.size,quantity:o.quantity,unit_price_cents:o.unit_price_cents,title_de:o.title_de,title_en:o.title_en}));
 data.rows.buyer_orders=data.rows.buyer_orders.map(o=>({...o,total_cents:o.unit_price_cents*o.quantity,cart_checkout:false,shipping_cents:0,policy_version:null,shipping_country:null}));
 data.rows.buyer_cart_items=[];data.rows.buyer_policy_snapshots=[];
 }
 if(data.version<3){data.rows.buyer_orders=data.rows.buyer_orders.map(o=>({...o,payment_mode:'test',shipping_address_json:null}));data.rows.store_commercial_activation=[];}
 const id=data.rows.stores[0].id;
 await transaction(db,async tx=>{
 await tx.query('LOCK TABLE stores IN ACCESS EXCLUSIVE MODE');
 if((await tx.query('SELECT count(*)::int AS n FROM stores')).rows[0].n!==0)throw Error('Restore destination is not empty');
 for(const [table,col,columns] of TABLES){
 const fields=columns.split(' ');
 if(!Array.isArray(data.rows[table]))throw Error('Missing table');
 for(const row of data.rows[table]){
 if(row[col]!==id||fields.some(f=>!Object.hasOwn(row,f)))throw Error('Invalid backup row');
 await tx.query('INSERT INTO '+table+'('+fields.join(',')+') VALUES('+fields.map((_,i)=>'$'+(i+1)).join(',')+')',fields.map(f=>row[f]));
 }
 }
 for(const [name,b64] of Object.entries(data.media)){
 if(!mediaDirectory)throw Error('Media directory required');
 if(await mediaStore(mediaDirectory).put(Buffer.from(b64,'base64'))!==name)throw Error('Media hash mismatch');
 }
 });
}
if(require.main===module){
 (async()=>{
 const {Pool}=require('pg');
 const {DATABASE_URL,STORE_SLUG,STORE_ORIGIN,STORE_MEDIA_DIRECTORY,STORE_BACKUP_KEY,STORE_RESTORE_CONFIRM}=process.env;
 const [action,file]=process.argv.slice(2);
 if(!DATABASE_URL||!STORE_SLUG||!STORE_ORIGIN||!file||!['backup','restore'].includes(action))throw Error('Usage: node standalone/backup.cjs backup|restore FILE');
 const db=new Pool({connectionString:DATABASE_URL});
 try{await (action==='backup'?backup:restore)(db,{slug:STORE_SLUG,origin:STORE_ORIGIN,mediaDirectory:STORE_MEDIA_DIRECTORY,file,key:STORE_BACKUP_KEY,confirm:STORE_RESTORE_CONFIRM});console.log(action+' completed');}finally{await db.end();}
 })().catch(()=>{console.error('Backup or restore failed; check customer configuration and maintenance state');process.exitCode=1;});
}
module.exports={backup,restore,encrypt,decrypt};
