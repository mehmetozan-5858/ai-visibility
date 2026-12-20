'use strict';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function createSandboxOrder(tx,storeId,input){
 const {requestId,productId,size,quantity}=input;
 if(!uuid.test(requestId)||!uuid.test(productId)||typeof size!=='string'||size.length>40||!Number.isInteger(quantity)||quantity<1||quantity>10)throw Error('Invalid order');
 // Serialize retries for one store and idempotency key, before changing stock.
 await tx.query('SELECT id FROM stores WHERE id=$1 FOR UPDATE',[storeId]);
 const existing=(await tx.query('SELECT * FROM storefront_orders WHERE store_id=$1 AND request_id=$2',[storeId,requestId])).rows[0];
 if(existing){
 if(existing.product_id!==productId||existing.size!==size||existing.quantity!==quantity)throw Error('Order key conflict');
 return existing;
 }
 const result=await tx.query(`UPDATE storefront_variants v SET stock=v.stock-$4
 FROM storefront_products p WHERE v.client_id=$1 AND v.product_id=$2 AND v.size=$3 AND v.stock >= $4
 AND p.client_id=v.client_id AND p.id=v.product_id AND p.published AND p.price_cents IS NOT NULL
 AND EXISTS(SELECT 1 FROM storefront_images i WHERE i.client_id=p.client_id AND i.product_id=p.id AND i.approved)
 RETURNING p.title_de,p.title_en,p.price_cents`,[storeId,productId,size,quantity]);
 const p=result.rows[0];if(!p)throw Error('Unavailable');
 return (await tx.query("INSERT INTO storefront_orders(store_id,request_id,product_id,size,quantity,unit_price_cents,title_de,title_en,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'sandbox_pending') RETURNING *",[storeId,requestId,productId,size,quantity,p.price_cents,p.title_de,p.title_en])).rows[0];
}
async function advanceSandboxOrder(tx,storeId,id,action,tracking=''){
 if(!uuid.test(id))throw Error('Invalid order');
 const order=(await tx.query('SELECT * FROM storefront_orders WHERE store_id=$1 AND id=$2 FOR UPDATE',[storeId,id])).rows[0];
 if(!order)throw Error('Order unavailable');
 let status;
 if(action==='pay'&&order.status==='sandbox_pending')status='sandbox_paid';
 else if(action==='ship'&&order.status==='sandbox_paid'&&typeof tracking==='string'&&tracking.trim()&&tracking.length<=120)status='sandbox_shipped';
 else if(action==='cancel'&&order.status==='sandbox_pending'){
 status='sandbox_cancelled';
 await tx.query('UPDATE storefront_variants SET stock=stock+$4 WHERE client_id=$1 AND product_id=$2 AND size=$3',[storeId,order.product_id,order.size,order.quantity]);
 }else throw Error('Invalid order transition');
 return (await tx.query('UPDATE storefront_orders SET status=$3,tracking=$4 WHERE store_id=$1 AND id=$2 RETURNING *',[storeId,id,status,status==='sandbox_shipped'?tracking.trim():null])).rows[0];
}
async function transaction(pool,fn){
 const c=await pool.connect();
 try{await c.query('BEGIN');const result=await fn(c);await c.query('COMMIT');return result;}
 catch(error){await c.query('ROLLBACK');throw error;}finally{c.release();}
}
module.exports={createSandboxOrder,advanceSandboxOrder,transaction};
