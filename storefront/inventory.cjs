'use strict';
function inventory(db, session) {
 const clientId=session?.clientId;
 if(typeof clientId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientId)) throw Error('Unauthorized');
 return {
 async setStock(id,size,stock) {
 if(typeof size!=='string'||!size.trim()||size.trim().length>40||!Number.isInteger(stock)||stock<0||stock>2147483647) throw Error('Invalid inventory');
 return (await db.query(`INSERT INTO storefront_variants(client_id,product_id,size,stock)
 SELECT client_id,id,$3,$4 FROM storefront_products WHERE client_id=$1 AND id=$2
 ON CONFLICT(client_id,product_id,size) DO UPDATE SET stock=EXCLUDED.stock RETURNING *`,[clientId,id,size.trim(),stock])).rows[0]??null;
 },
 async publish(id) {
 return (await db.query(`UPDATE storefront_products p SET published=true,updated_at=now()
 WHERE p.client_id=$1 AND p.id=$2 AND p.price_cents IS NOT NULL
 AND EXISTS(SELECT 1 FROM storefront_images i WHERE i.client_id=p.client_id AND i.product_id=p.id AND i.approved)
 AND EXISTS(SELECT 1 FROM storefront_variants v WHERE v.client_id=p.client_id AND v.product_id=p.id AND v.stock>0)
 RETURNING p.id`,[clientId,id])).rows[0]??null;
 }
 };
}
module.exports={inventory};
