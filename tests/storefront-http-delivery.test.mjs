import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createServer} from '../storefront/standalone/server.cjs';
import {hashPassword} from '../storefront/standalone/sessions.cjs';

test('customer-owned standalone HTTP journey, tenant boundary, sandbox only',async()=>{
 const db=new PGlite();
 const pool={query:(...args)=>db.query(...args),connect:async()=>({query:(...args)=>db.query(...args),release(){}})};
 const origin='https://shop.example';
 let server,locked;
 try{
 for(const f of ['001_store.sql','002_admin_orders.sql'])await db.exec(await readFile(new URL('../storefront/standalone/migrations/'+f,import.meta.url),'utf8'));
 const a=(await db.query("INSERT INTO stores(name,slug) VALUES('Synthetic A','a') RETURNING id")).rows[0].id;
 const b=(await db.query("INSERT INTO stores(name,slug) VALUES('Synthetic B','b') RETURNING id")).rows[0].id;
 const password='synthetic-password-never-production';
 await db.query('INSERT INTO store_admin_accounts VALUES($1,$2,$3)',[a,'owner',await hashPassword(password)]);
 server=createServer({db:pool,slug:'a',origin,allowedOrigins:['https://storage.example'],sandbox:true});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 let cookie='';
 const post=async(path,data,extra={})=>fetch(base+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/x-www-form-urlencoded',cookie,...extra},body:new URLSearchParams(data)});
 assert.match(await (await fetch(base+'/admin')).text(),/Verwaltung anmelden/);
 assert.equal((await post('/admin/create',{})).status,401);
 assert.equal((await post('/admin/login',{username:'owner',password:'wrong'})).status,401);
 assert.equal((await post('/admin/login',{username:'owner',password},{origin:'https://evil.example'})).status,403);
 const login=await post('/admin/login',{username:'owner',password});
 assert.equal(login.status,303);
 const raw=login.headers.get('set-cookie');
 assert.match(raw,/Secure; HttpOnly; SameSite=Strict/);
 cookie=raw.split(';')[0];
 assert.match(await (await fetch(base+'/admin?lang=en',{headers:{cookie}})).text(),/Store administration/);
 const p={title_de:'Jacke <script>',title_en:'Jacket <script>',description_de:'DE test',description_en:'EN test',price_cents:'1234'};
 assert.equal((await post('/admin/create',p)).status,303);
 const product=(await db.query('SELECT id FROM storefront_products WHERE client_id=$1',[a])).rows[0].id;
 const other=(await db.query("INSERT INTO storefront_products(client_id,title_de,title_en) VALUES($1,'Other','Other') RETURNING id",[b])).rows[0].id;
 assert.equal((await post('/admin/update',{...p,id:other})).status,409);
 assert.equal((await post('/admin/publish',{id:product})).status,409);
 assert.equal((await post('/admin/stock',{id:product,size:'M',stock:'2'})).status,303);
 assert.equal((await post('/admin/image',{id:product,url:'https://evil.example/fake.jpg'})).status,400);
 assert.equal((await post('/admin/image',{id:product,url:'https://storage.example/jacket.jpg',alt_de:'Jacke',alt_en:'Jacket'})).status,303);
 const image=(await db.query('SELECT id FROM storefront_images WHERE client_id=$1',[a])).rows[0].id;
 assert.equal((await post('/admin/approve',{id:image})).status,303);
 assert.equal((await post('/admin/publish',{id:product})).status,303);
 const html=await (await fetch(base+'/?lang=en')).text();
 assert.match(html,/Jacket &lt;script&gt;/);
 assert.doesNotMatch(html,/Jacket <script>/);
 assert.match(html,/Test order \(no charge\)/);
 const api=await (await fetch(base+'/api/catalog')).json();
 assert.equal(api.products.length,1);
 assert.equal(api.products[0].price_cents,1234);
 const payload={requestId:randomUUID(),productId:product,size:'M',quantity:'2'};
 assert.equal((await post('/sandbox/order',payload)).status,201);
 assert.equal((await post('/sandbox/order',payload)).status,201);
 assert.equal((await post('/sandbox/order',{...payload,quantity:'1'})).status,400);
 assert.equal((await post('/sandbox/order',{...payload,requestId:randomUUID()})).status,400);
 let order=(await db.query('SELECT * FROM storefront_orders')).rows[0];
 assert.equal(order.unit_price_cents,1234);
 assert.equal((await db.query('SELECT stock FROM storefront_variants')).rows[0].stock,0);
 assert.equal((await post('/admin/order',{id:order.id,action:'cancel'})).status,303);
 assert.equal((await post('/admin/order',{id:order.id,action:'cancel'})).status,400);
 assert.equal((await db.query('SELECT stock FROM storefront_variants')).rows[0].stock,2);
 assert.equal((await post('/sandbox/order',{...payload,requestId:randomUUID(),quantity:'1'})).status,201);
 order=(await db.query("SELECT * FROM storefront_orders WHERE status='sandbox_pending'")).rows[0];
 assert.equal((await post('/admin/order',{id:order.id,action:'ship',tracking:'TEST'})).status,400);
 assert.equal((await post('/admin/order',{id:order.id,action:'pay'})).status,303);
 assert.equal((await post('/admin/order',{id:order.id,action:'ship',tracking:'TEST'})).status,303);
 assert.equal((await db.query('SELECT status FROM storefront_orders WHERE id=$1',[order.id])).rows[0].status,'sandbox_shipped');
 locked=createServer({db:pool,slug:'b',origin});
 await new Promise(resolve=>locked.listen(0,'127.0.0.1',resolve));
 const lockedBase='http://127.0.0.1:'+locked.address().port;
 assert.match(await (await fetch(lockedBase+'/admin',{headers:{cookie}})).text(),/Verwaltung anmelden/);
 assert.equal((await fetch(lockedBase+'/sandbox/order',{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded',cookie},body:new URLSearchParams(payload)})).status,403);
 assert.equal((await post('/admin/logout',{})).status,303);
 assert.equal((await post('/admin/create',p)).status,401);
 }finally{if(server)await new Promise(resolve=>server.close(resolve));if(locked)await new Promise(resolve=>locked.close(resolve));await db.close();}
});

test('export includes executable source and lockfile, verifies manifest and refuses overwrite',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'store-export-'));const out=join(dir,'customer');
 try{
 const exporter=new URL('../storefront/standalone/export.mjs',import.meta.url);
 execFileSync(process.execPath,[exporter.pathname,out]);
 const manifest=JSON.parse(await readFile(join(out,'source-manifest.json'),'utf8'));
 for(const [name,hash] of Object.entries(manifest.sha256)){
 assert.equal(createHash('sha256').update(await readFile(join(out,name))).digest('hex'),hash);
 }
 assert.ok(manifest.sha256['standalone/server.cjs']);
 assert.ok(manifest.sha256['standalone/migrations/002_admin_orders.sql']);
 assert.ok(manifest.sha256['package-lock.json']);
 const imp=execFileSync(process.execPath,['-e',"require('./standalone/server.cjs'); console.log('loaded')"],{cwd:out,encoding:'utf8'});
 assert.match(imp,/loaded/);
 assert.throws(()=>execFileSync(process.execPath,[exporter.pathname,out],{stdio:'ignore'}));
 }finally{await rm(dir,{recursive:true,force:true});}
});
