'use strict';
const http=require('node:http');
const {Pool}=require('pg');
const {publicCatalog}=require('./images.cjs');
const {renderStore}=require('./render.cjs');
if(!process.env.DATABASE_URL||!process.env.STORE_SLUG) throw Error('Customer DATABASE_URL and STORE_SLUG required');
const db=new Pool({connectionString:process.env.DATABASE_URL});
const server=http.createServer(async(req,res)=>{
 res.setHeader('Content-Security-Policy',"default-src 'none'; img-src https:; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Cache-Control','no-store');
 try{
 const url=new URL(req.url,'http://localhost');
 if(req.method!=='GET'||url.pathname!=='/'){res.writeHead(404);return res.end('Not found');}
 const store=(await db.query('SELECT id,name FROM stores WHERE slug=$1',[process.env.STORE_SLUG])).rows[0];
 if(!store){res.writeHead(503);return res.end('Store not configured');}
 const products=await publicCatalog(db,store.id);
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
 res.end(renderStore({name:store.name,products,language:url.searchParams.get('lang')==='en'?'en':'de'}));
 }catch{res.writeHead(503);res.end('Store temporarily unavailable');}
});
server.listen(Number(process.env.PORT||3000));
