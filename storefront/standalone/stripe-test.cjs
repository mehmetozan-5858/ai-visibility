'use strict';
const {createHmac,timingSafeEqual}=require('node:crypto');
function verifyEvent(raw,header,secret,now=Math.floor(Date.now()/1000)){
 if(!Buffer.isBuffer(raw)||typeof header!=='string'||typeof secret!=='string'||!secret.startsWith('whsec_'))throw Error('Missing signature');
 const parts=header.split(',').map(s=>s.split('='));
 const stamps=parts.filter(([k])=>k==='t');
 if(stamps.length!==1||!/^\d+$/.test(stamps[0][1])||Math.abs(now-Number(stamps[0][1]))>300)throw Error('Signature timestamp');
 const expected=createHmac('sha256',secret).update(stamps[0][1]+'.').update(raw).digest();
 if(!parts.some(([k,v])=>k==='v1'&&/^[a-f0-9]{64}$/.test(v)&&timingSafeEqual(expected,Buffer.from(v,'hex'))))throw Error('Invalid signature');
 const e=JSON.parse(raw.toString('utf8'));
 if(e.livemode!==false||typeof e.id!=='string'||!/^evt_[a-zA-Z0-9_]+$/.test(e.id))throw Error('Not a test event');
 return e;
}
function testStripe({key,secret,origin,fetcher=fetch}){
 if(!/^sk_test_[a-zA-Z0-9_]+$/.test(key)||!/^whsec_[a-zA-Z0-9_]+$/.test(secret))throw Error('Only customer Stripe test credentials permitted');
 const base=new URL(origin);if(base.origin!==origin||base.protocol!=='https:')throw Error('Invalid origin');
 async function call(path,body,idempotency){
 const response=await fetcher('https://api.stripe.com/v1/'+path,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+key,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':idempotency},body:new URLSearchParams(body),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Stripe test service unavailable');
 return response.json();
 }
 async function sessionRequest(id,expire=false){
 if(!/^cs_test_[a-zA-Z0-9_]+$/.test(id))throw Error('Invalid test session');
 if(expire)return call('checkout/sessions/'+id+'/expire',{},'store-test-expire-'+id);
 const r=await fetcher('https://api.stripe.com/v1/checkout/sessions/'+id,{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('Stripe test session unavailable');return r.json();
 }
 return {
 retrieve:id=>sessionRequest(id),
 expire:id=>sessionRequest(id,true),
 verify:(raw,signature)=>verifyEvent(raw,signature,secret),
 async create(o){
 const body={mode:'payment','payment_method_types[0]':'card',success_url:origin+'/buyer?checkout=returned',cancel_url:origin+'/buyer?checkout=cancelled',
 client_reference_id:o.id,'metadata[order_id]':o.id,'metadata[store_id]':o.store_id};
 for(const [i,l] of o.lines.entries()){
 const base='line_items['+i+']';
 body[base+'[price_data][currency]']='eur';
 body[base+'[price_data][product_data][name]']=l.title_de+' / '+l.size;
 body[base+'[price_data][unit_amount]']=String(l.unit_price_cents);
 body[base+'[quantity]']=String(l.quantity);
 }
 if(o.shipping_country){
 body['shipping_address_collection[allowed_countries][0]']=o.shipping_country;
 body['shipping_options[0][shipping_rate_data][type]']='fixed_amount';
 body['shipping_options[0][shipping_rate_data][fixed_amount][currency]']='eur';
 body['shipping_options[0][shipping_rate_data][fixed_amount][amount]']=String(o.shipping_cents);
 body['shipping_options[0][shipping_rate_data][display_name]']='Test shipping';
 }
 const s=await call('checkout/sessions',body,'store-test-'+o.id);
 const url=new URL(s.url);
 if(s.livemode!==false||!/^cs_test_[a-zA-Z0-9_]+$/.test(s.id)||url.origin!=='https://checkout.stripe.com'||url.username||url.password||s.amount_total!==Number(o.total_cents)||s.currency!=='eur'||s.client_reference_id!==o.id)throw Error('Unexpected Stripe response');
 return {id:s.id,url:url.href};
 },
 async refund(o){
 if(!/^pi_[a-zA-Z0-9_]+$/.test(o.payment_intent))throw Error('Missing payment intent');
 const r=await call('refunds',{payment_intent:o.payment_intent,amount:String(Number(o.total_cents))},'store-test-refund-'+o.id);
 if(r.livemode!==false||!/^re_[a-zA-Z0-9_]+$/.test(r.id)||r.amount!==Number(o.total_cents)||r.currency!=='eur'||r.payment_intent!==o.payment_intent||r.status!=='succeeded')throw Error('Refund not confirmed');
 return r.id;
 }
 };
}
module.exports={testStripe,verifyEvent};
