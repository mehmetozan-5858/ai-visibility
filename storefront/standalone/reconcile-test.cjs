'use strict';
// Customer-owned pilot only. GET existing test checkout state; no charges, refunds or shipments.
const {testStripe}=require('./stripe-test.cjs');
const {reconcileBatch}=require('./buyer-orders.cjs');
async function main(env=process.env){
 if(env.STORE_SANDBOX!=='true'||env.STORE_STRIPE_TEST!=='true'||!env.DATABASE_URL||!env.STORE_SLUG)throw Error('Explicit isolated test configuration required');
 const stripe=testStripe({key:env.STORE_STRIPE_TEST_KEY,secret:env.STORE_STRIPE_TEST_WEBHOOK,origin:env.STORE_ORIGIN});
 const {Pool}=require('pg');
 const db=new Pool({connectionString:env.DATABASE_URL});
 try{
 const store=(await db.query('SELECT id FROM stores WHERE slug=$1',[env.STORE_SLUG])).rows[0];
 if(!store)throw Error('Store unavailable');
 const result=await reconcileBatch(db,store.id,stripe,100);
 console.log(JSON.stringify({mode:'test-only',...result}));
 if(result.failed)process.exitCode=1;
 }finally{await db.end();}
}
if(require.main===module)main().catch(()=>{console.error('Test reconciliation unavailable');process.exitCode=1;});
module.exports={main};
