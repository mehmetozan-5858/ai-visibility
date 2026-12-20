'use strict';
const {readFileSync,statSync}=require('node:fs');
const {transaction}=require('./orders.cjs');
function validateApproval(a,{slug,origin,profile}){
 if(!a||a.mode!=='live'||a.storeSlug!==slug||a.origin!==origin||
 !/^acct_[A-Za-z0-9]+$/.test(a.stripeAccountId)||a.profileVersion!==profile?.version||profile.mode!=='commercial'||
 a.ownerApproved!==true||a.legalApproved!==true||a.securityApproved!==true||a.publicationApproved!==true||
 typeof a.approvalReference!=='string'||a.approvalReference.trim().length<8||a.approvalReference.length>200)
 throw Error('Customer approval and exact commercial profile required');
 return Object.freeze({...a});
}
function loadApproval(file,context){
 if(!file||statSync(file).size>16384)throw Error('Customer approval file required');
 return validateApproval(JSON.parse(readFileSync(file,'utf8')),context);
}
async function activate(db,{slug,origin,profile,approval,stripe}){
 validateApproval(approval,{slug,origin,profile});
 if(stripe.mode!=='live')throw Error('Commercial adapter required');
 const account=await stripe.account();
 if(account.id!==approval.stripeAccountId||account.country!=='DE'||!account.charges_enabled||!account.payouts_enabled||!account.details_submitted)throw Error('Customer payment account is not ready');
 return transaction(db,async tx=>{
 const store=(await tx.query('SELECT id FROM stores WHERE slug=$1 FOR UPDATE',[slug])).rows[0];
 if(!store)throw Error('Customer store not found');
 const existing=(await tx.query('SELECT * FROM store_commercial_activation WHERE store_id=$1',[store.id])).rows[0];
 if(existing&&(existing.account_id!==account.id||existing.origin!==origin))throw Error('Customer account or domain changed');
 const contamination=(await tx.query("SELECT EXISTS(SELECT 1 FROM buyer_orders WHERE store_id=$1 AND payment_mode='test') OR EXISTS(SELECT 1 FROM storefront_orders WHERE store_id=$1) OR ($2 AND EXISTS(SELECT 1 FROM store_buyers WHERE store_id=$1)) AS blocked",[store.id,!existing])).rows[0];
 if(contamination.blocked)throw Error('Use a clean commercial database; never reuse synthetic buyers/orders');
 await tx.query('INSERT INTO store_commercial_activation(store_id,account_id,origin,approved_profile_version) VALUES($1,$2,$3,$4) ON CONFLICT(store_id) DO UPDATE SET approved_profile_version=excluded.approved_profile_version',[store.id,account.id,origin,profile.version]);
 return store.id;
 });
}
module.exports={validateApproval,loadApproval,activate};
