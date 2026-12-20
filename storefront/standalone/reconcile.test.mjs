import {test} from 'node:test';
import assert from 'node:assert/strict';
import {testDb} from './test-db.mjs';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {testStripe} from './stripe-test.cjs';
import {checkout,reconcile,reconcileBatch,webhook,refund,ship} from './buyer-orders.cjs';
import {transaction} from './orders.cjs';
import {main} from './reconcile-test.cjs';
test('provider-confirmed test reconciliation, buyer cancellation and single stock restoration',async()=>{
 const db=await testDb(),sessions=new Map(),calls=[];
 const stripe=testStripe({key:'sk_test_mock',secret:'whsec_mock',origin:'https://shop.example',fetcher:async(url,opt)=>{
 calls.push({url,method:opt.method});
 if(url.endsWith('/checkout/sessions')){
 const v=Object.fromEntries(opt.body),id='cs_test_'+v.client_reference_id.replaceAll('-','');
 const s={object:'checkout.session',livemode:false,id,url:'https://checkout.stripe.com/c/pay/'+id,metadata:{store_id:v['metadata[store_id]'],order_id:v.client_reference_id},client_reference_id:v.client_reference_id,currency:'eur',amount_total:Number(v['line_items[0][price_data][unit_amount]'])*Number(v['line_items[0][quantity]']),status:'open',payment_status:'unpaid'};
 sessions.set(id,s);return Response.json(s);
 }
 if(url.endsWith('/refunds')){const v=Object.fromEntries(opt.body);return Response.json({livemode:false,id:'re_test_'+v.payment_intent,amount:Number(v.amount),currency:'eur',payment_intent:v.payment_intent,status:'succeeded'});}
 const id=url.split('/').at(url.endsWith('/expire')?-2:-1),s=sessions.get(id);
 if(!s)return new Response('',{status:404});
 if(url.endsWith('/expire')){if(s.status!=='open')return new Response('',{status:400});s.status='expired';}
 return Response.json(s);
 }});
 try{
 await assert.rejects(main({}));
 for(const f of ['001_store.sql','002_admin_orders.sql','003_buyer_checkout.sql','004_cart_identity.sql','005_commercial_mode.sql'])await db.exec(await readFile(new URL('./migrations/'+f,import.meta.url),'utf8'));
 const store=(await db.query("INSERT INTO stores(name,slug) VALUES('Test','test') RETURNING id")).rows[0].id;
 const otherStore=(await db.query("INSERT INTO stores(name,slug) VALUES('Other','other') RETURNING id")).rows[0].id;
 const buyer=(await db.query("INSERT INTO store_buyers(store_id,username,password_hash) VALUES($1,'buyer','synthetic') RETURNING id",[store])).rows[0].id;
 const other=(await db.query("INSERT INTO store_buyers(store_id,username,password_hash) VALUES($1,'other','synthetic') RETURNING id",[store])).rows[0].id;
 const product=(await db.query("INSERT INTO storefront_products(client_id,title_de,title_en,price_cents,published) VALUES($1,'Jacke','Jacket',1000,true) RETURNING id",[store])).rows[0].id;
 await db.query("INSERT INTO storefront_variants VALUES($1,$2,'M',5)",[store,product]);await db.query("INSERT INTO storefront_images(client_id,product_id,image_url,approved) VALUES($1,$2,'https://img.example/a.jpg',true)",[store,product]);
 const stock=async()=>(await db.query('SELECT stock FROM storefront_variants WHERE client_id=$1',[store])).rows[0].stock;
 async function place(){const requestId=randomUUID();await checkout(db,store,buyer,{requestId,productId:product,size:'M',quantity:2},stripe);return (await db.query('SELECT * FROM buyer_orders WHERE request_id=$1',[requestId])).rows[0];}
 const event=(s,type)=>({id:'evt_'+randomUUID().replaceAll('-',''),type,data:{object:s}});
 let o=await place();assert.equal(await stock(),3);
 const n=calls.length;
 await assert.rejects(reconcile(db,store,o.id,stripe,{buyer:other,cancel:true}));
 await assert.rejects(reconcile(db,otherStore,o.id,stripe));assert.equal(calls.length,n);
 assert.equal(await reconcile(db,store,o.id,stripe),'open');assert.equal(calls.at(-1).method,'GET');assert.equal(await stock(),3);
 const s=sessions.get(o.stripe_session_id);s.amount_total=1;
 await assert.rejects(reconcile(db,store,o.id,stripe));assert.equal(await stock(),3);s.amount_total=2000;
 assert.equal(await reconcile(db,store,o.id,stripe,{buyer,cancel:true}),'expired');assert.equal(await stock(),5);
 const expired=event(s,'checkout.session.expired');assert.equal(await transaction(db,tx=>webhook(tx,store,expired)),'accepted');assert.equal(await stock(),5);
 assert.equal(await transaction(db,tx=>webhook(tx,store,expired)),'duplicate');assert.equal(await stock(),5);
 o=await place();const paid=sessions.get(o.stripe_session_id);paid.status='complete';paid.payment_status='paid';paid.payment_intent='pi_test_'+o.id.replaceAll('-','');
 await assert.rejects(reconcile(db,store,o.id,stripe,{buyer,cancel:true}));assert.equal(await stock(),3);
 assert.deepEqual(await reconcileBatch(db,store,stripe),{checked:1,open:0,expired:0,test_paid:1,failed:0});
 assert.equal(await transaction(db,tx=>webhook(tx,store,event(paid,'checkout.session.completed'))),'accepted');
 assert.equal(await stock(),3);
 assert.ok(await refund(db,store,o.id,stripe));assert.equal(await stock(),5);
 await assert.rejects(refund(db,store,o.id,stripe));assert.equal(await stock(),5);
 assert.equal(await transaction(db,tx=>webhook(tx,store,event(paid,'checkout.session.completed'))),'accepted');assert.equal(await stock(),5);
 o=await place();const shipped=sessions.get(o.stripe_session_id);shipped.status='complete';shipped.payment_status='paid';shipped.payment_intent='pi_test_'+o.id.replaceAll('-','');
 await reconcile(db,store,o.id,stripe);assert.ok(await ship(db,store,o.id,'TEST-TRACK'));
 await assert.rejects(refund(db,store,o.id,stripe));assert.equal(await stock(),3);
 }finally{await db.close();}
});
