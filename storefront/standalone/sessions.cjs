'use strict';
const {randomBytes,scrypt,timingSafeEqual,createHash}=require('node:crypto');
const {promisify}=require('node:util');
const derive=promisify(scrypt);
const digest=s=>createHash('sha256').update(s).digest('hex');
const SESSION='__Host-store_admin';
const dummy='0'.repeat(32)+':'+ '0'.repeat(128);
async function hashPassword(password){
 if(typeof password!=='string'||password.length<14||password.length>128) throw Error('Password must contain 14–128 characters');
 const salt=randomBytes(16).toString('hex');
 return salt+':'+(await derive(password,salt,64)).toString('hex');
}
async function verifyPassword(password,hash){
 if(typeof password!=='string'||password.length>128||typeof hash!=='string'||!/^([a-f0-9]{32}):([a-f0-9]{128})$/.test(hash))return false;
 const [salt,target]=hash.split(':');
 return timingSafeEqual(await derive(password,salt,64),Buffer.from(target,'hex'));
}
function cookieToken(request){
 const matches=(request.headers.cookie||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(SESSION+'='));
 return matches.length===1&&/^[a-f0-9]{64}$/.test(matches[0].slice(SESSION.length+1))?matches[0].slice(SESSION.length+1):null;
}
function sessionCookie(token='',age=0){return SESSION+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;}
async function login(db,storeId,username,password){
 const account=(await db.query('SELECT username,password_hash FROM store_admin_accounts WHERE store_id=$1 AND username=$2',[storeId,username])).rows[0];
 if(!await verifyPassword(password,account?.password_hash||dummy)||!account)return null;
 const token=randomBytes(32).toString('hex');
 await db.query('DELETE FROM store_admin_sessions WHERE expires_at<=now()');
 await db.query("INSERT INTO store_admin_sessions(token_hash,store_id,username,expires_at) VALUES($1,$2,$3,now()+interval '8 hours')",[digest(token),storeId,account.username]);
 return token;
}
async function session(db,storeId,request){
 const token=cookieToken(request);
 if(!token)return null;
 const row=(await db.query('SELECT username FROM store_admin_sessions WHERE token_hash=$1 AND store_id=$2 AND expires_at>now()',[digest(token),storeId])).rows[0];
 return row?{clientId:storeId,username:row.username,role:'owner'}:null;
}
async function logout(db,storeId,request){
 const token=cookieToken(request);
 if(token)await db.query('DELETE FROM store_admin_sessions WHERE token_hash=$1 AND store_id=$2',[digest(token),storeId]);
}
module.exports={hashPassword,verifyPassword,login,session,logout,sessionCookie};
