'use strict';
// verifySession must be supplied by the customer-owned authentication service.
// Never accept an auth subject or store role directly from an HTTP request.
async function authorizeStore(db,verifySession,request,slug,{ownerOnly=false}={}) {
 const identity=await verifySession(request);
 if(!identity || typeof identity.sub!=='string'||!identity.sub) return null;
 if(typeof slug!=='string'||!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return null;
 const result=await db.query(
 'SELECT s.id,m.role FROM stores s JOIN store_members m ON m.store_id=s.id WHERE s.slug=$1 AND m.auth_subject=$2',
 [slug,identity.sub]);
 const member=result.rows[0];
 if(!member||!['owner','editor'].includes(member.role)||(ownerOnly&&member.role!=='owner')) return null;
 return Object.freeze({clientId:member.id,role:member.role});
}
module.exports={authorizeStore};
