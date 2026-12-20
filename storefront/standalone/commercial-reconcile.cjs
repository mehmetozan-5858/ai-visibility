'use strict';
// Customer-run only, after actual commercial approval. GET provider status; never create/cancel/refund.
const {loadProfile}=require('./merchant-profile.cjs');
const {loadApproval}=require('./commercial-activation.cjs');
const {commercialStripe}=require('./stripe-test.cjs');
const {reconcileBatch}=require('./buyer-orders.cjs');
async function main(env=process.env){
 if(env.STORE_COMMERCIAL!=='true'||env.STORE_SANDBOX==='true'||env.STORE_STRIPE_TEST==='true'||!env.DATABASE_URL)throw Error('Commercial configuration required');
 const {STORE_SLUG:slug,STORE_ORIGIN:origin}=env,profile=loadProfile(env.STORE_COMMERCIAL_PROFILE,{commercial:true});
 const approval=loadApproval(env.STORE_COMMERCIAL_APPROVAL,{slug,origin,profile});
 const stripe=commercialStripe({key:env.STORE_STRIPE_LIVE_KEY,secret:env.STORE_STRIPE_LIVE_WEBHOOK,origin,approval});
 const account=await stripe.account();if(account.id!==approval.stripeAccountId)throw Error('Account mismatch');
 const {Pool}=require('pg'),db=new Pool({connectionString:env.DATABASE_URL});
 try{
 const store=(await db.query('SELECT s.id FROM stores s JOIN store_commercial_activation a ON a.store_id=s.id WHERE s.slug=$1 AND a.account_id=$2 AND a.origin=$3 AND a.approved_profile_version=$4',[slug,account.id,origin,profile.version])).rows[0];
 if(!store)throw Error('Commercial activation required');
 const counts=await reconcileBatch(db,store.id,stripe,100);console.log(JSON.stringify({mode:'live',...counts}));if(counts.failed)process.exitCode=1;
 }finally{await db.end();}
}
if(require.main===module)main().catch(()=>{console.error('Commercial reconciliation unavailable');process.exitCode=1;});
module.exports={main};
