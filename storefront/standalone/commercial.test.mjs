import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHmac,randomUUID} from 'node:crypto';
import {testDb} from './test-db.mjs';
import {createServer} from './server.cjs';
import {commercialStripe,testStripe} from './stripe-test.cjs';
import {commercialMailer} from './buyer-identity.cjs';
import {validateProfile,fields} from './merchant-profile.cjs';
import {activate} from './commercial-activation.cjs';
import {hashPassword} from './sessions.cjs';
const origin='https://shop.example',secret='whsec_mock_live',password='synthetic-test-password';
test('gated commercial checkout, address, cross-mode denial, refund and owner dispatch (mock providers only)',async()=>{
 const db=await testDb(),calls=[],messages=[],sessions=new Map();
 let server;
 const p=Object.fromEntries(fields.map(f=>[f,'Synthetic fixture only '+f]));
 const profile=validateProfile({mode:'commercial',country:'DE',shippingCents:500,pricesIncludeTax:true,de:p,en:p},{commercial:true});
 const approval={mode:'live',storeSlug:'test',origin,stripeAccountId:'acct_mock',profileVersion:profile.version,ownerApproved:true,legalApproved:true,securityApproved:true,publicationApproved:true,approvalReference:'SYNTHETIC TEST ONLY'};
 let account='acct_mock';
 const stripe=commercialStripe({key:'sk_live_mock',secret,origin,approval,fetcher:async(url,opt)=>{
 calls.push({url,method:opt.method});
 if(url.endsWith('/account'))return Response.json({id:account,country:'DE',charges_enabled:true,payouts_enabled:true,details_submitted:true});
 if(url.endsWith('/checkout/sessions')){
 const v=Object.fromEntries(opt.body);assert.equal(v['shipping_address_collection[allowed_countries][0]'],'DE');
 const id='cs_live_'+v.client_reference_id.replaceAll('-',''),s={object:'checkout.session',livemode:true,id,url:'https://checkout.stripe.com/c/pay/'+id,metadata:{store_id:v['metadata[store_id]'],order_id:v.client_reference_id},client_reference_id:v.client_reference_id,currency:'eur',amount_total:Number(v['line_items[0][price_data][unit_amount]'])*Number(v['line_items[0][quantity]'])+Number(v['shipping_options[0][shipping_rate_data][fixed_amount][amount]']),status:'open',payment_status:'unpaid'};sessions.set(id,s);return Response.json(s);
 }
 if(url.endsWith('/refunds')){const v=Object.fromEntries(opt.body);return Response.json({livemode:true,id:'re_mock_'+v.payment_intent,currency:'eur',amount:Number(v.amount),payment_intent:v.payment_intent,status:'succeeded'});}
 const s=sessions.get(url.split('/').at(url.endsWith('/expire')?-2:-1));
 if(!s)return new Response('',{status:404});if(url.endsWith('/expire'))s.status='expired';return Response.json(s);
 }});
 const mailer=commercialMailer({approval,host:'smtp.example',port:587,user:'mock',password:'mock',from:'owner@example.com',transportFactory:()=>({sendMail:async m=>{messages.push(m);return {accepted:[m.to]};}})});
 try{
 for(const f of ['001_store.sql','002_admin_orders.sql','003_buyer_checkout.sql','004_cart_identity.sql','005_commercial_mode.sql'])await db.exec(await readFile(new URL('./migrations/'+f,import.meta.url),'utf8'));
 const store=(await db.query("INSERT INTO stores(name,slug) VALUES('Synthetic','test') RETURNING id")).rows[0].id;
 const product=(await db.query("INSERT INTO storefront_products(client_id,title_de,title_en,price_cents,published) VALUES($1,'Jacke','Jacket',1000,true) RETURNING id",[store])).rows[0].id;
 await db.query("INSERT INTO storefront_variants VALUES($1,$2,'M',5)",[store,product]);
 await db.query("INSERT INTO storefront_images(client_id,product_id,image_url,approved) VALUES($1,$2,'https://img.example/a.jpg',true)",[store,product]);
 await db.query('INSERT INTO store_admin_accounts VALUES($1,$2,$3)',[store,'owner',await hashPassword(password)]);
 const ctx={db,slug:'test',origin,stripeLive:stripe,mailer,profile,approval};
 assert.throws(()=>createServer({...ctx,sandbox:true}));
 assert.throws(()=>createServer({...ctx,approval:{...approval,ownerApproved:false}}));
 assert.throws(()=>commercialStripe({key:'sk_test_mock',secret,origin,approval}));
 assert.throws(()=>testStripe({key:'sk_live_mock',secret,origin}));
 account='acct_other';await assert.rejects(activate(db,{...ctx,stripe}));account='acct_mock';
 const contaminated=(await db.query("INSERT INTO store_buyers(store_id,username,password_hash) VALUES($1,'oldtest','mock') RETURNING id",[store])).rows[0].id;
 await assert.rejects(activate(db,{...ctx,stripe}));await db.query('DELETE FROM store_buyers WHERE id=$1',[contaminated]);
 server=createServer(ctx);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const get=(path,cookie='')=>fetch(base+path,{headers:{cookie},redirect:'manual'});
 const post=(path,body,cookie='')=>fetch(base+path,{method:'POST',redirect:'manual',headers:{origin,cookie,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(body)});
 const signed=(s,{testMode=false,route='/webhooks/stripe-live',eventId='evt_'+randomUUID().replaceAll('-','')}={})=>{
 const event={id:eventId,livemode:!testMode,type:'checkout.session.completed',data:{object:s}},raw=JSON.stringify(event),stamp=Math.floor(Date.now()/1000),sig=createHmac('sha256',secret).update(stamp+'.'+raw).digest('hex');
 return fetch(base+route,{method:'POST',headers:{'content-type':'application/json','stripe-signature':'t='+stamp+',v1='+sig},body:raw});
 };
 assert.equal((await get('/')).status,503);
 await activate(db,{...ctx,stripe});
 assert.match(await(await get('/?lang=en')).text(),/Add to cart/);
 assert.doesNotMatch(await(await get('/?lang=en')).text(),/Sandbox only|Stripe test checkout/);
 const reg=await post('/buyer/register',{username:'buyer',password,email:'buyer@example.com'});assert.equal(reg.status,303);
 const cookie=reg.headers.get('set-cookie').split(';')[0];assert.ok(messages.length===1);
 const token=messages[0].text.match(/token=([a-f0-9]{64})/)[1];
 await post('/buyer/cart',{productId:product,size:'M',quantity:1},cookie);
 const consent={policyVersion:profile.version,acceptPolicy:'yes'};
 assert.equal((await post('/buyer/cart-checkout',{requestId:randomUUID(),...consent},cookie)).status,403);
 assert.equal((await post('/buyer/verify',{token})).status,303);
 assert.equal((await post('/buyer/checkout',{requestId:randomUUID(),productId:product,size:'M',quantity:1},cookie)).status,403);
 const place=async()=>{await post('/buyer/cart',{productId:product,size:'M',quantity:1},cookie);const requestId=randomUUID();const r=await post('/buyer/cart-checkout',{requestId,...consent,total_cents:1},cookie);assert.equal(r.status,303);return (await db.query('SELECT * FROM buyer_orders WHERE request_id=$1',[requestId])).rows[0];};
 let o=await place();assert.equal(o.payment_mode,'live');assert.equal(Number(o.total_cents),1500);
 const s=sessions.get(o.stripe_session_id);s.status='complete';s.payment_status='paid';s.payment_intent='pi_mock_'+o.id.replaceAll('-','');
 assert.equal((await signed(s,{testMode:true})).status,400);assert.equal((await signed(s,{route:'/webhooks/stripe-test'})).status,404);
 assert.equal((await signed(s)).status,409); // no validated shipping address
 s.collected_information={shipping_details:{name:'Synthetic Buyer',address:{line1:'Teststraße 1',line2:'',city:'Berlin',postal_code:'10115',country:'DE'}}};
 assert.equal((await signed({...s,amount_total:1})).status,409);
 assert.equal((await signed(s)).status,200);assert.equal((await signed(s)).status,200);
 assert.equal((await db.query('SELECT status FROM buyer_orders WHERE id=$1',[o.id])).rows[0].status,'paid');
 const owner=(await post('/admin/login',{username:'owner',password})).headers.get('set-cookie').split(';')[0];
 assert.match(await(await get('/admin/buyer-orders',owner)).text(),/Teststraße 1/);
 assert.doesNotMatch(await(await get('/buyer',cookie)).text(),/Teststraße 1/);
 assert.equal((await post('/admin/buyer-action',{id:o.id,action:'refund'},owner)).status,400);
 assert.equal((await post('/admin/buyer-action',{id:o.id,action:'refund',confirm:'yes'},owner)).status,303);
 assert.equal((await post('/admin/buyer-action',{id:o.id,action:'refund',confirm:'yes'},owner)).status,400);
 assert.equal((await db.query('SELECT stock FROM storefront_variants')).rows[0].stock,5);
 o=await place();const s2=sessions.get(o.stripe_session_id);Object.assign(s2,{status:'complete',payment_status:'paid',payment_intent:'pi_mock_'+o.id.replaceAll('-',''),collected_information:s.collected_information});
 assert.equal((await signed(s2)).status,200);
 assert.equal((await post('/admin/buyer-action',{id:o.id,action:'ship',tracking:'TEST-FAKE',confirm:'yes'},owner)).status,400);
 assert.equal((await post('/admin/buyer-action',{id:o.id,action:'ship',tracking:'1234567890',confirm:'yes'},owner)).status,303);
 assert.equal((await db.query('SELECT status FROM buyer_orders WHERE id=$1',[o.id])).rows[0].status,'shipped');
 assert.equal((await post('/admin/buyer-action',{id:o.id,action:'refund',confirm:'yes'},owner)).status,400);
 // Test mode cannot be opened against a commercially activated database.
 const testServer=createServer({db,slug:'test',origin,sandbox:true});await new Promise(r=>testServer.listen(0,'127.0.0.1',r));
 try{assert.equal((await fetch('http://127.0.0.1:'+testServer.address().port+'/')).status,503);}finally{await new Promise(r=>testServer.close(r));}
 assert.ok(calls.every(c=>c.url.startsWith('https://api.stripe.com/v1/')));
 }finally{if(server)await new Promise(r=>server.close(r));await db.close();}
});
