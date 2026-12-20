'use strict';
const {transaction}=require('./orders.cjs');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function setItem(db,store,buyer,input){
 const quantity=Number(input.quantity);
 if(!uuid.test(input.productId)||typeof input.size!=='string'||input.size.length>40||!Number.isInteger(quantity)||quantity<0||quantity>10)throw Error('Invalid cart item');
 return transaction(db,async tx=>{
 await tx.query('SELECT id FROM stores WHERE id=$1 FOR UPDATE',[store]);
 if(quantity===0){await tx.query('DELETE FROM buyer_cart_items WHERE store_id=$1 AND buyer_id=$2 AND product_id=$3 AND size=$4',[store,buyer,input.productId,input.size]);return;}
 const p=(await tx.query(`SELECT v.stock FROM storefront_variants v JOIN storefront_products p ON p.client_id=v.client_id AND p.id=v.product_id WHERE v.client_id=$1 AND v.product_id=$2 AND v.size=$3 AND v.stock>=$4 AND p.published AND p.price_cents>0 AND EXISTS(SELECT 1 FROM storefront_images i WHERE i.client_id=p.client_id AND i.product_id=p.id AND i.approved)`,[store,input.productId,input.size,quantity])).rows[0];
 if(!p)throw Error('Item unavailable');
 const existing=(await tx.query('SELECT count(*)::int n FROM buyer_cart_items WHERE store_id=$1 AND buyer_id=$2 AND (product_id<>$3 OR size<>$4)',[store,buyer,input.productId,input.size])).rows[0].n;
 if(existing>=20)throw Error('Cart limit');
 await tx.query('INSERT INTO buyer_cart_items VALUES($1,$2,$3,$4,$5) ON CONFLICT(store_id,buyer_id,product_id,size) DO UPDATE SET quantity=EXCLUDED.quantity',[store,buyer,input.productId,input.size,quantity]);
 });
}
async function list(db,store,buyer){
 return (await db.query(`SELECT c.*,p.title_de,p.title_en,p.price_cents,p.published,v.stock,EXISTS(SELECT 1 FROM storefront_images i WHERE i.client_id=p.client_id AND i.product_id=p.id AND i.approved) AS has_image FROM buyer_cart_items c JOIN storefront_products p ON p.client_id=c.store_id AND p.id=c.product_id JOIN storefront_variants v ON v.client_id=c.store_id AND v.product_id=c.product_id AND v.size=c.size WHERE c.store_id=$1 AND c.buyer_id=$2 ORDER BY c.product_id,c.size`,[store,buyer])).rows;
}
module.exports={setItem,list};
