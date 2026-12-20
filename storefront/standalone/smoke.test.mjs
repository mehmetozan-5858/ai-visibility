import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {createServer} from './server.cjs';
test('fresh independent migration and public HTTP startup',async()=>{
 const db=new PGlite();
 let server;
 try{
 for(const f of ['001_store.sql','002_admin_orders.sql','003_buyer_checkout.sql','004_cart_identity.sql','005_commercial_mode.sql'])await db.exec(await readFile(new URL('./migrations/'+f,import.meta.url),'utf8'));
 await db.query("INSERT INTO stores(name,slug) VALUES('Independent test','test')");
 server=createServer({db,slug:'test',origin:'https://test.example'});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 assert.match(await(await fetch(base+'/')).text(),/Kollektion/);
 assert.match(await(await fetch(base+'/?lang=en')).text(),/Collection/);
 assert.deepEqual(await(await fetch(base+'/api/catalog')).json(),{name:'Independent test',products:[]});
 assert.match(await(await fetch(base+'/admin')).text(),/Verwaltung anmelden/);
 }finally{if(server)await new Promise(resolve=>server.close(resolve));await db.close();}
});
