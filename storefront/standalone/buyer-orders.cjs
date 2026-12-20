'use strict';
const {transaction}=require('./orders.cjs');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function reserve(tx,store,buyer,v,fromCart=false,profile=null,mode='test'){
 if(!uuid.test(v.requestId))throw Error('Invalid order key');
 if(mode==='live'&&profile?.mode!=='commercial')throw Error('Approved policies required');
 if(profile&&(!fromCart||v.policyVersion!==profile.version||v.acceptPolicy!=='yes'))throw Error('Current checkout policy confirmation required');
 await tx.query('SELECT id FROM stores WHERE id=$1 FOR UPDATE',[store]);
 const existing=(await tx.query('SELECT * FROM buyer_orders WHERE store_id=$1 AND buyer_id=$2 AND request_id=$3',[store,buyer,v.requestId])).rows[0];
 if(existing){
 if(existing.payment_mode!==mode||existing.cart_checkout!==fromCart||(!fromCart&&(existing.product_id!==v.productId||existing.size!==v.size||existing.quantity!==Number(v.quantity))))throw Error('Key conflict');
 return existing;
 }
 const items=fromCart?(await tx.query('SELECT product_id,size,quantity FROM buyer_cart_items WHERE store_id=$1 AND buyer_id=$2 ORDER BY product_id,size',[store,buyer])).rows:[{product_id:v.productId,size:v.size,quantity:Number(v.quantity)}];
 if(!items.length||items.length>20)throw Error('Cart empty or too large');
 const lines=[];let total=0;
 for(const i of items){
 if(!uuid.test(i.product_id)||typeof i.size!=='string'||i.size.length>40||!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>10)throw Error('Invalid order');
 const p=(await tx.query(`UPDATE storefront_variants v SET stock=v.stock-$4 FROM storefront_products p
 WHERE v.client_id=$1 AND v.product_id=$2 AND v.size=$3 AND v.stock >= $4
 AND p.client_id=v.client_id AND p.id=v.product_id AND p.published AND p.price_cents>0
 AND EXISTS(SELECT 1 FROM storefront_images i WHERE i.client_id=p.client_id AND i.product_id=p.id AND i.approved)
 RETURNING p.title_de,p.title_en,p.price_cents`,[store,i.product_id,i.size,i.quantity])).rows[0];
 if(!p)throw Error('Unavailable');total+=p.price_cents*i.quantity;
 if(total>2147483647)throw Error('Order total too large');
 lines.push({...i,title_de:p.title_de,title_en:p.title_en,unit_price_cents:p.price_cents});
 }
 if(profile){
 const snapshot=JSON.stringify(profile);
 await tx.query('INSERT INTO buyer_policy_snapshots(store_id,version,profile_json) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[store,profile.version,snapshot]);
 const saved=(await tx.query('SELECT profile_json FROM buyer_policy_snapshots WHERE store_id=$1 AND version=$2',[store,profile.version])).rows[0];
 if(saved?.profile_json!==snapshot)throw Error('Policy snapshot mismatch');
 }
 const first=lines[0];
 const shipping=profile?.shippingCents||0;total+=shipping;if(total>2147483647)throw Error("Order total too large");
 const o=(await tx.query("INSERT INTO buyer_orders(store_id,buyer_id,request_id,product_id,size,quantity,unit_price_cents,title_de,title_en,status,total_cents,cart_checkout,shipping_cents,policy_version,shipping_country,payment_mode) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'reserved',$10,$11,$12,$13,$14,$15) RETURNING *",[store,buyer,v.requestId,first.product_id,first.size,first.quantity,first.unit_price_cents,first.title_de,first.title_en,total,fromCart,shipping,profile?.version??null,profile?.country??null,mode])).rows[0];
 for(const l of lines)await tx.query('INSERT INTO buyer_order_lines VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[store,o.id,l.product_id,l.size,l.quantity,l.unit_price_cents,l.title_de,l.title_en]);
 if(fromCart)await tx.query('DELETE FROM buyer_cart_items WHERE store_id=$1 AND buyer_id=$2',[store,buyer]);
 return o;
}
async function checkout(db,store,buyer,v,stripe,fromCart=false,profile=null){
 const o=await transaction(db,tx=>reserve(tx,store,buyer,v,fromCart,profile,stripe.mode||'test'));
 return continueCheckout(db,store,buyer,o.id,stripe);
}
async function linesFor(db,store,id){return (await db.query('SELECT * FROM buyer_order_lines WHERE store_id=$1 AND order_id=$2 ORDER BY product_id,size',[store,id])).rows;}
async function continueCheckout(db,store,buyer,id,stripe){
 if(!uuid.test(id))throw Error('Invalid order');
 const o=(await db.query('SELECT * FROM buyer_orders WHERE store_id=$1 AND buyer_id=$2 AND id=$3',[store,buyer,id])).rows[0];
 if(!o||o.payment_mode!==(stripe.mode||'test'))throw Error('Unavailable');
 if(o.status==='checkout_open')return o.checkout_url;
 if(o.status!=='reserved')throw Error('Order is not open');
 // Do not issue a new charge after the provider idempotency window. Reconcile manually.
 if(Date.now()-new Date(o.created_at).getTime()>23*60*60*1000)throw Error('Reservation requires reconciliation');
 const lines=await linesFor(db,store,o.id);
 if(!lines.length||lines.reduce((sum,l)=>sum+l.unit_price_cents*l.quantity,0)+o.shipping_cents!==Number(o.total_cents))throw Error("Invalid order snapshot");
 const buyerEmail=o.payment_mode==='live'?(await db.query('SELECT email FROM store_buyers WHERE store_id=$1 AND id=$2 AND email_verified_at IS NOT NULL',[store,buyer])).rows[0]?.email:null;
 const s=await stripe.create({...o,lines,buyer_email:buyerEmail});
 const updated=(await db.query("UPDATE buyer_orders SET stripe_session_id=$4,checkout_url=$5,status='checkout_open' WHERE store_id=$1 AND buyer_id=$2 AND id=$3 AND (status='reserved' OR (status='checkout_open' AND stripe_session_id=$4)) RETURNING checkout_url",[store,buyer,id,s.id,s.url])).rows[0];
 if(!updated)throw Error('Order not open');
 return updated.checkout_url;
}
async function matchSession(tx,store,s,mode='test'){
 if(!s||s.object!=='checkout.session'||s.livemode!==(mode==='live')||!new RegExp('^cs_'+mode+'_[a-zA-Z0-9_]+$').test(s.id)||s.metadata?.store_id!==store||!uuid.test(s.metadata?.order_id)||s.client_reference_id!==s.metadata.order_id)throw Error('Session identity mismatch');
 const order=(await tx.query('SELECT * FROM buyer_orders WHERE store_id=$1 AND id=$2 FOR UPDATE',[store,s.metadata.order_id])).rows[0];
 if(!order||order.payment_mode!==mode||order.stripe_session_id!==s.id||s.currency!=='eur'||s.amount_total!==Number(order.total_cents))throw Error('Session does not match order');
 return order;
}
async function restoreStock(tx,store,orderId){
 for(const l of await linesFor(tx,store,orderId)){
 const r=await tx.query('UPDATE storefront_variants SET stock=stock+$4 WHERE client_id=$1 AND product_id=$2 AND size=$3 RETURNING product_id',[store,l.product_id,l.size,l.quantity]);
 if(!r.rows.length)throw Error('Missing reserved variant');
 }
}
function addressSnapshot(s){
 const d=s.collected_information?.shipping_details||s.shipping_details;
 const a=d?.address;
 const safe=(v,max,required=true)=>{if(typeof v!=='string'||v.length>max||/[\x00-\x1f\x7f]/.test(v)||(required&&!v.trim()))throw Error('Invalid delivery address');return v.trim();};
 if(a?.country!=='DE'||!/^\d{5}$/.test(a.postal_code||''))throw Error('German delivery address required');
 return JSON.stringify({name:safe(d.name,200),line1:safe(a.line1,200),line2:safe(a.line2||'',200,false),city:safe(a.city,120),postal_code:a.postal_code,country:'DE'});
}
async function applySession(tx,store,order,s){
 const live=order.payment_mode==='live',paid=live?'paid':'test_paid',shipped=live?'shipped':'test_shipped',refunded=live?'refunded':'test_refunded';
 if(s.status==='open'&&s.payment_status==='unpaid')return 'open';
 if(s.status==='expired'&&s.payment_status==='unpaid'){
 if(order.status==='checkout_open'){
 await tx.query("UPDATE buyer_orders SET status='expired',checkout_url=NULL WHERE id=$1",[order.id]);
 await restoreStock(tx,store,order.id);
 }else if(order.status!=='expired')throw Error('Unexpected expiry state');
 return 'expired';
 }
 if(s.payment_status!=='paid'||s.status!=='complete'||!/^pi_[a-zA-Z0-9_]+$/.test(s.payment_intent))throw Error('Payment not confirmed');
 if(order.status==='checkout_open')await tx.query("UPDATE buyer_orders SET status=$3,payment_intent=$2,checkout_url=NULL,shipping_address_json=$4 WHERE id=$1",[order.id,s.payment_intent,paid,live?addressSnapshot(s):null]);
 else if(![paid,shipped,'refund_pending',refunded].includes(order.status)||order.payment_intent!==s.payment_intent)throw Error('Unexpected payment state');
 return paid;
}
async function webhook(tx,store,event,mode='test'){
 if(event.livemode!==(mode==='live')&&event.livemode!==undefined)throw Error('Event mode mismatch');
 if(!['checkout.session.completed','checkout.session.expired','checkout.session.async_payment_succeeded'].includes(event.type))return 'ignored';
 const s=event.data?.object;
 const order=await matchSession(tx,store,s,mode);
 if((await tx.query('SELECT event_id FROM buyer_payment_events WHERE event_id=$1',[event.id])).rows.length)return 'duplicate';
 if(event.type==='checkout.session.expired'?(s.status!=='expired'||s.payment_status!=='unpaid'):(s.status!=='complete'||s.payment_status!=='paid'))throw Error('Event status mismatch');
 await applySession(tx,store,order,s);
 await tx.query('INSERT INTO buyer_payment_events(event_id,store_id,order_id) VALUES($1,$2,$3)',[event.id,store,order.id]);
 return 'accepted';
}
async function reconcile(db,store,id,stripe,{buyer=null,cancel=false}={}){
 if(!uuid.test(id)||cancel&&!buyer)throw Error('Invalid reconciliation');
 const o=(await db.query("SELECT * FROM buyer_orders WHERE store_id=$1 AND id=$2 AND status='checkout_open' AND ($3::uuid IS NULL OR buyer_id=$3) AND payment_mode=$4",[store,id,buyer,stripe.mode||'test'])).rows[0];
 if(!o)throw Error('Open order unavailable');
 // Cancellation is confirmed by the provider, never inferred from the browser return.
 const s=await (cancel?stripe.expire(o.stripe_session_id):stripe.retrieve(o.stripe_session_id));
 if(s?.id!==o.stripe_session_id||cancel&&(s.status!=='expired'||s.payment_status!=='unpaid'))throw Error('Provider state mismatch');
 return transaction(db,async tx=>applySession(tx,store,await matchSession(tx,store,s,stripe.mode||'test'),s));
}
async function reconcileBatch(db,store,stripe,limit=50){
 if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('Invalid batch size');
 const rows=(await db.query("SELECT id FROM buyer_orders WHERE store_id=$1 AND status='checkout_open' AND payment_mode=$3 ORDER BY created_at,id LIMIT $2",[store,limit,stripe.mode||'test'])).rows;
 const counts={checked:0,open:0,expired:0,[stripe.mode==='live'?'paid':'test_paid']:0,failed:0};
 for(const o of rows){counts.checked++;try{counts[await reconcile(db,store,o.id,stripe)]++;}catch{counts.failed++;}}
 return counts;
}
async function ship(db,store,id,tracking,mode='test'){
 if(!uuid.test(id)||typeof tracking!=='string'||!(mode==='live'?/^(?!TEST-)[A-Z0-9-]{6,60}$/:/^TEST-[A-Z0-9-]{3,60}$/).test(tracking))throw Error('Synthetic tracking required');
 return (await db.query("UPDATE buyer_orders SET status=$4,tracking=$3 WHERE store_id=$1 AND id=$2 AND status=$5 AND payment_mode=$6 RETURNING id",[store,id,tracking,mode==='live'?'shipped':'test_shipped',mode==='live'?'paid':'test_paid',mode])).rows[0]??null;
}
async function refund(db,store,id,stripe){
 if(!uuid.test(id))throw Error('Invalid order');
 const o=(await db.query("UPDATE buyer_orders SET status='refund_pending',refund_started_at=COALESCE(refund_started_at,now()) WHERE store_id=$1 AND id=$2 AND status IN ($3,'refund_pending') AND payment_mode=$4 RETURNING *",[store,id,stripe.mode==='live'?'paid':'test_paid',stripe.mode||'test'])).rows[0];
 if(!o||Date.now()-new Date(o.refund_started_at).getTime()>23*60*60*1000)throw Error('Refund requires reconciliation');
 // Provider idempotency key prevents duplicate test refunds on retry.
 const refundId=await stripe.refund(o);
 return transaction(db,async tx=>{
 const result=(await tx.query("UPDATE buyer_orders SET status=$4,refund_id=$3 WHERE store_id=$1 AND id=$2 AND status='refund_pending' AND payment_mode=$5 RETURNING id",[store,id,refundId,stripe.mode==='live'?'refunded':'test_refunded',stripe.mode||'test'])).rows[0];
 if(result)await restoreStock(tx,store,id);
 return result??null;
 });

}
module.exports={checkout,continueCheckout,webhook,ship,refund,linesFor,reconcile,reconcileBatch};
