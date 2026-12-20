'use strict';
const {randomBytes,createHash}=require('node:crypto');
const {hashPassword,verifyPassword}=require('./sessions.cjs');
const {transaction}=require('./orders.cjs');
const cookie='__Host-store_buyer';
const digest=s=>createHash('sha256').update(s).digest('hex');
const dummy='0'.repeat(32)+':'+ '0'.repeat(128);
const validName=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9_.-]{2,63}$/.test(s);
async function register(db,storeId,username,password,email=null){
 if(!validName(username))throw Error('Invalid username');
 const hash=await hashPassword(password);
 const result=await db.query('INSERT INTO store_buyers(store_id,username,password_hash,email) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id',[storeId,username,hash,email]);
 return result.rows[0]??null;
}
function token(req){
 const matches=(req.headers.cookie||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(cookie+'='));
 const value=matches.length===1?matches[0].slice(cookie.length+1):'';
 return /^[a-f0-9]{64}$/.test(value)?value:null;
}
function sessionCookie(value='',seconds=0){return cookie+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+seconds;}
async function login(db,storeId,username,password){
 if(!validName(username))return null;
 return transaction(db,async tx=>{
 const a=(await tx.query('SELECT id,password_hash FROM store_buyers WHERE store_id=$1 AND username=$2 FOR UPDATE',[storeId,username])).rows[0];
 if(!await verifyPassword(password,a?.password_hash||dummy)||!a)return null;
 const value=randomBytes(32).toString('hex');
 await tx.query('DELETE FROM store_buyer_sessions WHERE expires_at<=now()');
 await tx.query("INSERT INTO store_buyer_sessions(token_hash,store_id,buyer_id,expires_at) VALUES($1,$2,$3,now()+interval '8 hours')",[digest(value),storeId,a.id]);
 return value;});

}
async function session(db,storeId,req){
 const value=token(req);if(!value)return null;
 return (await db.query('SELECT b.id,b.username,b.email,b.email_verified_at FROM store_buyer_sessions s JOIN store_buyers b ON b.store_id=s.store_id AND b.id=s.buyer_id WHERE s.token_hash=$1 AND s.store_id=$2 AND s.expires_at>now()',[digest(value),storeId])).rows[0]??null;
}
async function logout(db,storeId,req){const value=token(req);if(value)await db.query('DELETE FROM store_buyer_sessions WHERE token_hash=$1 AND store_id=$2',[digest(value),storeId]);}
module.exports={register,login,session,logout,sessionCookie};
