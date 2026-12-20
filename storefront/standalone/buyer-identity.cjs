'use strict';
const {randomBytes,createHash}=require('node:crypto');
const {transaction}=require('./orders.cjs');
const {hashPassword}=require('./sessions.cjs');
const digest=t=>createHash('sha256').update(t).digest('hex');
function normalizeEmail(input){
 if(typeof input!=='string')return null;
 const s=input.trim().toLowerCase();
 return s.length<=254&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s)&&!s.includes('..')?s:null;
}
async function issue(db,store,email,purpose,mailer,origin){
 email=normalizeEmail(email);
 if(!email||!['verify','reset'].includes(purpose))return;
 const token=randomBytes(32).toString('hex');
 const buyer=await transaction(db,async tx=>{
 const b=(await tx.query('SELECT id,email,email_verified_at FROM store_buyers WHERE store_id=$1 AND email=$2 FOR UPDATE',[store,email])).rows[0];
 if(!b||(purpose==='verify'?Boolean(b.email_verified_at):!b.email_verified_at))return null;
 const recent=(await tx.query("SELECT 1 FROM buyer_identity_tokens WHERE store_id=$1 AND buyer_id=$2 AND purpose=$3 AND created_at>now()-interval '60 seconds'",[store,b.id,purpose])).rows[0];
 if(recent)return null;
 await tx.query('DELETE FROM buyer_identity_tokens WHERE store_id=$1 AND buyer_id=$2 AND purpose=$3',[store,b.id,purpose]);
 await tx.query("INSERT INTO buyer_identity_tokens(token_hash,store_id,buyer_id,purpose,expires_at) VALUES($1,$2,$3,$4,now()+interval '30 minutes')",[digest(token),store,b.id,purpose]);
 return b;
 });
 if(!buyer)return;
 const path=purpose==='verify'?'/buyer/verify':'/buyer/reset';
 const link=origin+path+'?token='+token;
 await mailer.send({to:buyer.email,purpose,link});
}
async function consume(db,store,token,purpose,password){
 if(typeof token!=='string'||!(/^[a-f0-9]{64}$/.test(token))||!['verify','reset'].includes(purpose))throw Error('Invalid token');
 const hash=purpose==='reset'?await hashPassword(password):null;
 return transaction(db,async tx=>{
 const candidate=(await tx.query('SELECT buyer_id FROM buyer_identity_tokens WHERE token_hash=$1 AND store_id=$2 AND purpose=$3 AND expires_at>now()',[digest(token),store,purpose])).rows[0];
 if(!candidate)throw Error('Expired or invalid token');
 await tx.query('SELECT id FROM store_buyers WHERE store_id=$1 AND id=$2 FOR UPDATE',[store,candidate.buyer_id]);
 const row=(await tx.query('DELETE FROM buyer_identity_tokens WHERE token_hash=$1 AND store_id=$2 AND purpose=$3 AND expires_at>now() RETURNING buyer_id',[digest(token),store,purpose])).rows[0];
 if(!row)throw Error('Expired or invalid token');
 if(purpose==='verify'){
 await tx.query('UPDATE store_buyers SET email_verified_at=COALESCE(email_verified_at,now()) WHERE store_id=$1 AND id=$2',[store,row.buyer_id]);
 }else{
 await tx.query('UPDATE store_buyers SET password_hash=$3 WHERE store_id=$1 AND id=$2 AND email_verified_at IS NOT NULL',[store,row.buyer_id,hash]);
 await tx.query('DELETE FROM store_buyer_sessions WHERE store_id=$1 AND buyer_id=$2',[store,row.buyer_id]);
 await tx.query('DELETE FROM buyer_identity_tokens WHERE store_id=$1 AND buyer_id=$2',[store,row.buyer_id]);
 }
 return true;
 });
}
function makeMailer({host,port,user,password,from,allowed,transportFactory,live=false}){
 const normalized=normalizeEmail(from);
 const recipients=new Set((allowed||[]).map(normalizeEmail).filter(Boolean));
 if(!normalized||typeof host!=='string'||!/^[a-zA-Z0-9.-]+$/.test(host)||![465,587].includes(port)||!user||!password||(!live&&!recipients.size))throw Error('Customer SMTP test configuration required');
 const create=transportFactory||require('nodemailer').createTransport;
 const transport=create({host,port,secure:port===465,requireTLS:true,auth:{user,pass:password},tls:{rejectUnauthorized:true,minVersion:'TLSv1.2'},connectionTimeout:15000,greetingTimeout:15000,socketTimeout:20000});
 const allows=email=>live?Boolean(normalizeEmail(email)):recipients.has(normalizeEmail(email));
 return {mode:live?'live':'test',allows,async send({to,purpose,link}){
 if(!allows(to))throw Error('Recipient not approved for pilot');
 if(!['verify','reset'].includes(purpose)||typeof link!=='string'||!link.startsWith('https://'))throw Error('Invalid message');
 const subject=purpose==='verify'?(live?'Account verification / Konto bestätigen':'Test account verification / Testkonto bestätigen'):(live?'Password reset / Passwort zurücksetzen':'Test password reset / Testpasswort zurücksetzen');
 const result=await transport.sendMail({from:normalized,to,subject,text:(live?'':'Test only / Nur Test. ')+'Link (30 min): '+link+'\nIf unsolicited, ignore this message. / Falls unaufgefordert, ignorieren.'});
 if(!Array.isArray(result.accepted)||!result.accepted.some(x=>normalizeEmail(x)===normalizeEmail(to)))throw Error('Test email not accepted');
 }};
}
const testMailer=config=>makeMailer({...config,live:false});
const commercialMailer=config=>{if(config.approval?.mode!=='live')throw Error('Commercial approval required');return makeMailer({...config,live:true});};
module.exports={normalizeEmail,issue,consume,testMailer,commercialMailer};
