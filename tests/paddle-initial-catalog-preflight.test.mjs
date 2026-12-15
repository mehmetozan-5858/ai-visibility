import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {verifyPaddleInitialScanCatalog} from '../lib/paddle-checkout.js';
import {servicePrice} from '../lib/regional-pricing.js';

const id='pri_01m82hgnrczs09ewr29f4kdjwn';
const env={PADDLE_LIVE_INITIAL_SCAN_PRICE_EUR:id};
const plan=servicePrice({service:'business-diagnosis',country:'DE'});
const price={id,status:'active',billing_cycle:null,tax_mode:'internal',unit_price:{currency_code:'EUR',amount:'11900'},
 unit_price_overrides:[],product:{status:'active',name:'AI Visibility – Initial Scan Software Access'}};
const ok=(data)=>({ok:true,json:async()=>({data})});

test('German country variants get the same one-time EUR quote; catalog reads only the exact pinned price',async()=>{
 for(const country of ['DE','Deutschland','Germany','Almanya']){
  assert.equal(servicePrice({service:'business-diagnosis',country}).currency,'EUR');
 }
 const seen=[];
 await verifyPaddleInitialScanCatalog({apiKey:'isolated-fixture',plan,env,fetchImpl:async(url,options)=>{
   seen.push([url,options.method,options.redirect,options.cache]);return ok(price);
 }});
 assert.deepEqual(seen,[[`https://api.paddle.com/prices/${id}?include=product`,'GET','error','no-store']]);
});
test('missing, mismatched, recurring, redirected, or unconfirmed catalog prices fail closed',async()=>{
 const common={apiKey:'isolated-fixture',plan,env};
 for(const changed of [{status:'archived'},{unit_price:{currency_code:'EUR',amount:'12900'}},
   {unit_price:{currency_code:'USD',amount:'11900'}},{billing_cycle:{interval:'month',frequency:1}},
   {tax_mode:'external'},{unit_price_overrides:[{country_codes:['DE']}]},
   {product:{status:'active',name:'Another product'}},{id:'different'}]){
  await assert.rejects(verifyPaddleInitialScanCatalog({...common,fetchImpl:async()=>ok({...price,...changed})}),/paddle-catalog-mismatch/);
 }
 await assert.rejects(verifyPaddleInitialScanCatalog({...common,fetchImpl:async()=>{throw Error('private failure')}}),/paddle-catalog-unavailable/);
 await assert.rejects(verifyPaddleInitialScanCatalog({...common,env:{},fetchImpl:async()=>assert.fail('network on missing price')}),/paddle-catalog-unavailable/);
 let read=false;
 await verifyPaddleInitialScanCatalog({...common,plan:{code:'business-monitoring',kind:'monthly',currency:'EUR'},fetchImpl:async()=>{read=true}});
 assert.equal(read,false);
});
test('route stops before a payment intent or Paddle transaction if the configured price cannot be verified',async()=>{
 const src=(await readFile(new URL('../app/api/payment/paddle/route.js',import.meta.url),'utf8'))
   .replace(/^import .*;$/gm,'').replace(/export /g,'');
 const calls=[];
 const handler=new Function('process','enforceSameOrigin','checkRateLimit','verifyPaymentAccessToken','PADDLE_SERVICE_CODES',
  'paddleLiveReadiness','getClientProfile','servicePrice','verifyPaddleInitialScanCatalog','getOrCreatePaymentIntent',
  'createPaddleLiveTransaction','console',src+';return POST')(
   {env:{PADDLE_LIVE_API_KEY:'fixture',NEXT_PUBLIC_PADDLE_LIVE_CLIENT_TOKEN:'fixture'}},
   ()=>null,()=>null,async()=>({clientId:'fixture',service:'business-diagnosis'}),['business-diagnosis'],
   ()=>({ready:true}),async()=>({country:'DE'}),servicePrice,
   async()=>{calls.push('read-only-preflight');throw Error('paddle-catalog-mismatch')},
   ()=>{calls.push('intent')},()=>{calls.push('transaction')},{error:()=>{}});
 const res=await handler(new Request('https://example.test/api/payment/paddle',{method:'POST',body:JSON.stringify({consent:true,token:'fixture'})}));
 assert.equal(res.status,503);
 assert.equal((await res.json()).code,'paddle-catalog-not-verified');
 assert.deepEqual(calls,['read-only-preflight']);
});
