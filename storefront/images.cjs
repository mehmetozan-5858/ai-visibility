'use strict';
// Register URLs from a trusted storage adapter only; no remote fetching.
function images(db,session,allowedOrigins) {
 const clientId=session?.clientId;
 if(typeof clientId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientId)) throw Error('Unauthorized');
 return {
 async register(productId,url,altDe='',altEn='') {
 const u=new URL(url);
 if(u.protocol!=='https:'||u.username||u.password||!allowedOrigins.includes(u.origin)) throw Error('Invalid image origin');
 if(typeof altDe!=='string'||typeof altEn!=='string'||altDe.length>500||altEn.length>500) throw Error('Invalid alt text');
 return (await db.query('INSERT INTO storefront_images(client_id,product_id,image_url,alt_de,alt_en) SELECT client_id,id,$3,$4,$5 FROM storefront_products WHERE client_id=$1 AND id=$2 RETURNING *',[clientId,productId,u.href,altDe,altEn])).rows[0]??null;
 },
 async remove(imageId) {
 return (await db.query('DELETE FROM storefront_images WHERE client_id=$1 AND id=$2 RETURNING id',[clientId,imageId])).rows[0]??null;
 },
 async approve(imageId) {
 return (await db.query('UPDATE storefront_images SET approved=true WHERE client_id=$1 AND id=$2 RETURNING id',[clientId,imageId])).rows[0]??null;
 }
 };
}
async function publicCatalog(db,verifiedStoreClientId) {
 return (await db.query(`SELECT p.id,p.title_de,p.title_en,p.description_de,p.description_en,p.price_cents,p.currency,
 (SELECT json_agg(json_build_object('url',i.image_url,'alt_de',i.alt_de,'alt_en',i.alt_en) ORDER BY i.position,i.id) FROM storefront_images i WHERE i.client_id=p.client_id AND i.product_id=p.id AND i.approved) AS images,
 (SELECT json_agg(v.size ORDER BY v.size) FROM storefront_variants v WHERE v.client_id=p.client_id AND v.product_id=p.id AND v.stock>0) AS sizes
 FROM storefront_products p WHERE p.client_id=$1 AND p.published AND p.price_cents IS NOT NULL
 AND EXISTS(SELECT 1 FROM storefront_images i WHERE i.client_id=p.client_id AND i.product_id=p.id AND i.approved)
 AND EXISTS(SELECT 1 FROM storefront_variants v WHERE v.client_id=p.client_id AND v.product_id=p.id AND v.stock>0)
 ORDER BY p.created_at DESC,p.id`,[verifiedStoreClientId])).rows;
}
module.exports={images,publicCatalog};

