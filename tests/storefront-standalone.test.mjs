import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import auth from '../storefront/standalone/auth.cjs';
import catalogModule from '../storefront/catalog.cjs';
import inventoryModule from '../storefront/inventory.cjs';
import imageModule from '../storefront/images.cjs';
test('independent store lifecycle and cross-store denial',async()=>{
 const db=new PGlite();
 try {
 await db.exec(await readFile(new URL('../storefront/standalone/migrations/001_store.sql',import.meta.url),'utf8'));
 const a=(await db.query("INSERT INTO stores(name,slug) VALUES('Demo A','demo-a') RETURNING id")).rows[0].id;
 const b=(await db.query("INSERT INTO stores(name,slug) VALUES('Demo B','demo-b') RETURNING id")).rows[0].id;
 await db.query("INSERT INTO store_members VALUES($1,'subject-a','owner'),($2,'subject-b','editor')",[a,b]);
 const verify=async()=>({sub:'subject-a'});
 const session=await auth.authorizeStore(db,verify,{},'demo-a');
 assert.equal(session.clientId,a);
 assert.equal(await auth.authorizeStore(db,verify,{},'demo-b'),null);
 assert.equal(await auth.authorizeStore(db,async()=>null,{},'demo-a'),null);
 assert.equal(await auth.authorizeStore(db,async()=>({sub:'subject-b'}),{},'demo-b',{ownerOnly:true}),null);
 const cat=catalogModule.catalog(db,session);
 const inv=inventoryModule.inventory(db,session);
 const img=imageModule.images(db,session,['https://example.com']);
 const p=await cat.create({title_de:'Jacke',title_en:'Jacket',price_cents:10000});
 assert.equal(await inv.publish(p.id),null);
 assert.equal(await catalogModule.catalog(db,{clientId:b}).update(p.id,{title_de:'X',title_en:'X'}),null);
 assert.equal(await inventoryModule.inventory(db,{clientId:b}).setStock(p.id,'M',1),null);
 await inv.setStock(p.id,'M',2);
 const i=await img.register(p.id,'https://example.com/jacket.jpg');
 assert.equal(await inv.publish(p.id),null);
 await img.approve(i.id);
 assert.ok(await inv.publish(p.id));
 assert.equal((await imageModule.publicCatalog(db,a)).length,1);
 assert.equal((await imageModule.publicCatalog(db,b)).length,0);
 await inv.setStock(p.id,'M',0);
 assert.equal((await imageModule.publicCatalog(db,a)).length,0);
 } finally {await db.close();}
});
