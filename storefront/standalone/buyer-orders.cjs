'use strict';
const {transaction}=require('./orders.cjs');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function reserve(tx,store,buyer,v){
 const quantity=Number(v.quantity);
 if(!uuid.test(v.requestId)||!uuid.test(v.productId)||typeof v.size!=='string'||v.size.length>40||!Number.isInteger(quantity)||quantity<1||quantity>10)throw Error('Invalid order');
 await tx.query('SELECT id FROM stores WHERE id=$1 FOR UPDATE',[store]);
 const existing=(await tx.query('SELECT * FROM buyer_orders WHERE store_id=$1 AND buyer_id=$2 AND request_id=$3',[store,buyer,v.requestId])).rows[0];
 if(existing){
 if(existing.product_id!==v.productId||existing.size!==v.size||existing.quantity!==quantity)throw Error('Key conflict');
 return existing;
 }
 const p=(await tx.query(`UPDATE storefront_variants v SET stock=v.stock-$4 FROM storefront_products p
 WHERE v.client_id=$1 AND v.product_id=$2 AND v.size=$3 AND v.stock >= $4
 AND p.client_id=v.client_id AND p.id=v.product_id AND p.published AND p.price_cents>0
 AND EXISTS(SELECT 1 FROM storefront_images i WHERE i.client_id=p.client_id AND i.product_id=p.id AND i.approved)
 RETURNING p.title_de,p.title_en,p.price_cents`,[store,v.productId,v.size,quantity])).rows[0];
 if(!p)throw Error('Unavailable');
 return (await tx.query("INSERT INTO buyer_orders(store_id,buyer_id,request_id,product_id,size,quantity,unit_price_cents,title_de,title_en,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'reserved') RETURNING *",[store,buyer,v.requestId,v.productId,v.size,quantity,p.price_cents,p.title_de,p.title_en])).rows[0];
}
async function checkout(db,store,buyer,v,stripe){
 const o=await transaction(db,tx=>reserve(tx,store,buyer,v));
 return continueCheckout(db,store,buyer,o.id,stripe);
}
async function continueCheckout(db,store,buyer,id,stripe){
 if(!uuid.test(id))throw Error('Invalid order');
 const o=(await db.query('SELECT * FROM buyer_orders WHERE store_id=$1 AND buyer_id=$2 AND id=$3',[store,buyer,id])).rows[0];
 if(!o)throw Error('Unavailable');
 if(o.status==='checkout_open')return o.checkout_url;
 if(o.status!=='reserved')throw Error('Order is not open');
 // Do not issue a new charge after the provider idempotency window. Reconcile manually.
 if(Date.now()-new Date(o.created_at).getTime()>23*60*60*1000)throw Error('Reservation requires reconciliation');
 const s=await stripe.create(o);
 const updated=(await db.query("UPDATE buyer_orders SET stripe_session_id=$4,checkout_url=$5,status='checkout_open' WHERE store_id=$1 AND buyer_id=$2 AND id=$3 AND (status='reserved' OR (status='checkout_open' AND stripe_session_id=$4)) RETURNING checkout_url",[store,buyer,id,s.id,s.url])).rows[0];
 if(!updated)throw Error('Order not open');
 return updated.checkout_url;
}
async function webhook(tx,store,event){
 if(!['checkout.session.completed','checkout.session.expired','checkout.session.async_payment_succeeded'].includes(event.type))return 'ignored';
 const s=event.data?.object;
 if(!s||s.object!=='checkout.session'||s.livemode!==false||s.metadata?.store_id!==store||!uuid.test(s.metadata?.order_id)||s.client_reference_id!==s.metadata.order_id)throw Error('Event identity mismatch');
 const order=(await tx.query('SELECT * FROM buyer_orders WHERE store_id=$1 AND id=$2 FOR UPDATE',[store,s.metadata.order_id])).rows[0];
 if(!order||order.stripe_session_id!==s.id||s.currency!=='eur'||s.amount_total!==order.unit_price_cents*order.quantity)throw Error('Event does not match order');
 if((await tx.query('SELECT event_id FROM buyer_payment_events WHERE event_id=$1',[event.id])).rows.length)return 'duplicate';
 if(event.type==='checkout.session.expired'){
 if(s.status!=='expired'||s.payment_status!=='unpaid')throw Error('Invalid expiry');
 if(order.status==='checkout_open'){
 await tx.query("UPDATE buyer_orders SET status='expired',checkout_url=NULL WHERE id=$1",[order.id]);
 await tx.query('UPDATE storefront_variants SET stock=stock+$4 WHERE client_id=$1 AND product_id=$2 AND size=$3',[store,order.product_id,order.size,order.quantity]);
 }
 }else{
 if(s.payment_status!=='paid'||s.status!=='complete'||!/^pi_[a-zA-Z0-9_]+$/.test(s.payment_intent))throw Error('Payment not confirmed');
 if(order.status==='checkout_open')await tx.query("UPDATE buyer_orders SET status='test_paid',payment_intent=$2,checkout_url=NULL WHERE id=$1",[order.id,s.payment_intent]);
 else if(!['test_paid','test_shipped','refund_pending','test_refunded'].includes(order.status)||order.payment_intent!==s.payment_intent)throw Error('Unexpected payment state');
 }
 await tx.query('INSERT INTO buyer_payment_events(event_id,store_id,order_id) VALUES($1,$2,$3)',[event.id,store,order.id]);
 return 'accepted';
}
async function ship(db,store,id,tracking){
 if(!uuid.test(id)||typeof tracking!=='string'||!/^TEST-[A-Z0-9-]{3,60}$/.test(tracking))throw Error('Synthetic tracking required');
 return (await db.query("UPDATE buyer_orders SET status='test_shipped',tracking=$3 WHERE store_id=$1 AND id=$2 AND status='test_paid' RETURNING id",[store,id,tracking])).rows[0]??null;
}
async function refund(db,store,id,stripe){
 if(!uuid.test(id))throw Error('Invalid order');
 const o=(await db.query("UPDATE buyer_orders SET status='refund_pending',refund_started_at=COALESCE(refund_started_at,now()) WHERE store_id=$1 AND id=$2 AND status IN ('test_paid','refund_pending') RETURNING *",[store,id])).rows[0];
 if(!o||Date.now()-new Date(o.refund_started_at).getTime()>23*60*60*1000)throw Error('Refund requires reconciliation');
 // Provider idempotency key prevents duplicate test refunds on retry.
 const refundId=await stripe.refund(o);
 return (await db.query("UPDATE buyer_orders SET status='test_refunded',refund_id=$3 WHERE store_id=$1 AND id=$2 AND status='refund_pending' RETURNING id",[store,id,refundId])).rows[0]??null;
}
module.exports={checkout,continueCheckout,webhook,ship,refund};
