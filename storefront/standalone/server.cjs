'use strict';
const http=require('node:http');
const {publicCatalog,images}=require('../images.cjs');
const {catalog}=require('../catalog.cjs');
const {inventory}=require('../inventory.cjs');
const {renderStore}=require('./render.cjs');
const {loginPage,adminPage,page}=require('./admin-render.cjs');
const auth=require('./sessions.cjs');
const orders=require('./orders.cjs');
const {mediaStore,MAX_IMAGE}=require('./media.cjs');
const {handler:buyerHandler}=require('./buyer-http.cjs');
const {testStripe,commercialStripe}=require('./stripe-test.cjs');
const {testMailer,commercialMailer}=require('./buyer-identity.cjs');
const {loadProfile}=require('./merchant-profile.cjs');
const {loadApproval,validateApproval,activate}=require('./commercial-activation.cjs');
function createServer({db,slug,origin,allowedOrigins=[],sandbox=false,mediaDirectory=null,stripeTest=null,stripeLive=null,approval=null,mailer=null,profile=null}){
 const canonical=new URL(origin);
 if(canonical.protocol!=='https:'||canonical.origin!==origin||canonical.username||canonical.password)throw Error('Require canonical customer HTTPS origin');
 if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))throw Error('Invalid customer store slug');
 if(allowedOrigins.some(s=>{const u=new URL(s);return u.origin!==s||u.protocol!=='https:';}))throw Error('Invalid storage origins');
 const commercial=Boolean(stripeLive);
 if(commercial){if(sandbox||stripeTest||stripeLive.mode!=='live'||mailer?.mode!=='live')throw Error('Separate approved commercial mode required');validateApproval(approval,{slug,origin,profile});}
 else if((stripeTest||mailer||profile)&&!sandbox||stripeTest?.mode==='live'||mailer?.mode==='live'||profile?.mode==='commercial')throw Error('Stripe pilot requires isolated sandbox');
 const stripe=stripeLive||stripeTest;
 const pilot=stripe?buyerHandler({db,origin,stripe,mailer,profile}):null;
 const media=mediaDirectory?mediaStore(mediaDirectory):null;
 // Bounded global login attempt window; production ingress rate limiting remains required.
 let attempts=0,windowStart=Date.now();
 return http.createServer(async(req,res)=>{
 res.setHeader('Content-Security-Policy',"default-src 'none'; img-src https:; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Strict-Transport-Security','max-age=31536000');
 const respond=(status,body,type='text/html; charset=utf-8')=>{res.writeHead(status,{'Content-Type':type});res.end(body);};
 try{
 const url=new URL(req.url,'http://localhost'), lang=url.searchParams.get('lang')==='en'?'en':'de';
 const en=lang==='en', t=(a,b)=>en?a:b;
 const redirect=()=>{res.writeHead(303,{Location:'/admin?lang='+lang});res.end();};
 const error=(status)=>respond(status,page(t('Request unsuccessful','Anfrage fehlgeschlagen'),'<p>'+t('Please check your input or sign in.','Bitte prüfen Sie Ihre Eingaben oder melden Sie sich an.')+'</p>',lang));
 const upload=url.pathname==='/admin/upload';
 const type=req.headers['content-type']||'';
 const buyerRoute=url.pathname.startsWith('/buyer')||url.pathname==='/policies'||url.pathname==='/webhooks/stripe-test'||url.pathname==='/webhooks/stripe-live'||url.pathname==='/admin/buyer-orders'||url.pathname==='/admin/buyer-action';
 if(!buyerRoute&&req.method==='POST'&&(req.headers.origin!==origin||!(upload?/^multipart\/form-data;/i.test(type):/^application\/x-www-form-urlencoded(?:;|$)/i.test(type))))return error(403);
 const store=(await db.query('SELECT id,name FROM stores WHERE slug=$1',[slug])).rows[0];
 if(!store)return error(503);
 if(commercial||sandbox){
 const activation=(await db.query('SELECT * FROM store_commercial_activation WHERE store_id=$1',[store.id])).rows[0];
 if(commercial?(!activation||activation.account_id!==approval.stripeAccountId||activation.origin!==origin||activation.approved_profile_version!==profile.version):Boolean(activation))return error(503);
 }
 if(url.pathname.startsWith('/webhooks/')&&url.pathname!==(commercial?'/webhooks/stripe-live':'/webhooks/stripe-test'))return error(404);
 if(buyerRoute){if(!pilot)return error(404);await pilot({req,res,url,lang,store,respond});return;}
 if(req.method==='GET'&&url.pathname==='/'){const all=await publicCatalog(db,store.id),id=url.searchParams.get('product');const products=id?all.filter(p=>p.id===id):all;if(id&&!products.length)return error(404);return respond(200,renderStore({name:store.name,products,language:lang,sandbox,commercial,buyerPilot:Boolean(pilot),merchantProfile:Boolean(profile),uploadEnabled:Boolean(media)}));}
 if(req.method==='GET'&&url.pathname==='/api/catalog')return respond(200,JSON.stringify({name:store.name,products:await publicCatalog(db,store.id)}),'application/json; charset=utf-8');
 const user=await auth.session(db,store.id,req);
 if(req.method==='GET'&&url.pathname.startsWith('/media/')){
 if(!media)return error(404);
 const id=url.pathname.slice(7),link=origin+'/media/'+id;
 const row=(await db.query('SELECT i.id FROM storefront_images i JOIN storefront_products p ON p.client_id=i.client_id AND p.id=i.product_id WHERE i.client_id=$1 AND i.image_url=$2 AND ($3 OR (i.approved AND p.published)) LIMIT 1',[store.id,link,Boolean(user)])).rows[0];
 if(!row)return error(404);
 const photo=await media.get(id);if(!photo)return error(404);
 return respond(200,photo.bytes,photo.mime);
 }
 if(req.method==='GET'&&url.pathname==='/admin'){
 if(!user)return respond(200,loginPage(lang));
 const [products,variants,imageRows,orderRows]=await Promise.all([
 catalog(db,user).list(),db.query('SELECT * FROM storefront_variants WHERE client_id=$1',[store.id]),
 db.query('SELECT * FROM storefront_images WHERE client_id=$1',[store.id]),
 sandbox?db.query('SELECT * FROM storefront_orders WHERE store_id=$1 ORDER BY created_at DESC LIMIT 100',[store.id]):{rows:[]}
 ]);
 return respond(200,adminPage({products,variants:variants.rows,images:imageRows.rows,orders:orderRows.rows,lang,sandbox,commercial,buyerPilot:Boolean(pilot),uploadEnabled:Boolean(media)}));
 }
 if(req.method!=='POST')return error(404);
 const isLogin=url.pathname==='/admin/login', isOrder=url.pathname==='/sandbox/order';
 if(!isLogin&&!isOrder&&!user)return error(401);
 if(isOrder&&!sandbox)return error(403);
 const chunks=[];let count=0;
 for await(const chunk of req){count+=chunk.length;if(count>(upload?MAX_IMAGE+65536:32768)){res.writeHead(413);res.end();return;}chunks.push(chunk);}
 if(upload){
 if(!media||!user)return error(403);
 const data=await new Response(Buffer.concat(chunks),{headers:{'content-type':type}}).formData();
 if(new Set(data.keys()).size!==Array.from(data.keys()).length)return error(400);
 const id=data.get('id'),photo=data.get('photo');
 if(typeof id!=='string'||!photo||typeof photo.arrayBuffer!=='function'||photo.size>MAX_IMAGE)return error(400);
 const product=(await db.query('SELECT id FROM storefront_products WHERE client_id=$1 AND id=$2',[store.id,id])).rows[0];
 if(!product)return error(404);
 const altDe=data.get('alt_de')??'',altEn=data.get('alt_en')??'';
 if(typeof altDe!=='string'||typeof altEn!=='string'||altDe.length>500||altEn.length>500)return error(400);
 const imageId=await media.put(Buffer.from(await photo.arrayBuffer()));
 const registered=await images(db,user,[origin]).register(id,origin+'/media/'+imageId,altDe,altEn);
 if(!registered)return error(409);
 return redirect();
 }
 const params=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
 if(new Set(params.keys()).size!==Array.from(params.keys()).length)return error(400);
 const v=Object.fromEntries(params);
 if(isLogin){
 if(Date.now()-windowStart>60000){attempts=0;windowStart=Date.now();}
 if(++attempts>20)return error(429);
 if(typeof v.username!=='string'||v.username.length>120)return error(400);
 const token=await auth.login(db,store.id,v.username,v.password);
 if(!token)return error(401);
 res.setHeader('Set-Cookie',auth.sessionCookie(token,28800));return redirect();
 }
 if(isOrder){
 const order=await orders.transaction(db,tx=>orders.createSandboxOrder(tx,store.id,{...v,quantity:Number(v.quantity)}));
 return respond(201,page(t('Test order recorded','Testbestellung erfasst'),'<p>'+t('No charge or shipment was made.','Es wurde keine Zahlung oder Lieferung ausgelöst.')+'</p><p>'+order.id+'</p>',lang));
 }
 const cat=catalog(db,user),inv=inventory(db,user),img=images(db,user,allowedOrigins);
 const product={title_de:v.title_de,title_en:v.title_en,description_de:v.description_de,description_en:v.description_en,price_cents:v.price_cents===''?null:(v.price_cents===undefined?NaN:Number(v.price_cents))};
 let result;
 switch(url.pathname){
 case '/admin/logout':await auth.logout(db,store.id,req);res.setHeader('Set-Cookie',auth.sessionCookie());return redirect();
 case '/admin/create':result=await cat.create(product);break;
 case '/admin/update':result=await cat.update(v.id,product);break;
 case '/admin/hide':result=await cat.hide(v.id);break;
 case '/admin/stock':result=await inv.setStock(v.id,v.size,v.stock===''?NaN:Number(v.stock));break;
 case '/admin/image':result=await img.register(v.id,v.url,v.alt_de,v.alt_en);break;
 case '/admin/remove-image':result=await img.remove(v.id);break;
 case '/admin/approve':result=await img.approve(v.id);break;
 case '/admin/publish':result=await inv.publish(v.id);break;
 case '/admin/order':if(!sandbox)return error(403);result=await orders.transaction(db,tx=>orders.advanceSandboxOrder(tx,store.id,v.id,v.action,v.tracking));break;
 default:return error(404);
 }
 if(!result)return error(409);
 return redirect();
 }catch(error){if(!res.headersSent)respond(400,'Invalid request','text/plain; charset=utf-8');else res.end();}
 });
}
async function start(env=process.env){
 const {Pool}=require('pg');
 const {DATABASE_URL,STORE_SLUG,STORE_ORIGIN}=env;
 if(!DATABASE_URL||!STORE_SLUG||!STORE_ORIGIN)throw Error('Customer DATABASE_URL, STORE_SLUG and STORE_ORIGIN required');
 const db=new Pool({connectionString:DATABASE_URL});
 try{
 const live=env.STORE_COMMERCIAL==='true';
 const smtp={host:env.STORE_SMTP_HOST,port:Number(env.STORE_SMTP_PORT),user:env.STORE_SMTP_USER,password:env.STORE_SMTP_PASSWORD,from:env.STORE_SMTP_FROM};
 let profile=null,mailer=null,stripeTest=null,stripeLive=null,approval=null;
 if(live){
 if(env.STORE_SANDBOX==='true'||env.STORE_STRIPE_TEST==='true'||env.STORE_SMTP_TEST==='true'||env.STORE_MERCHANT_TEST_PROFILE)throw Error('Cannot mix test and live mode');
 profile=loadProfile(env.STORE_COMMERCIAL_PROFILE,{commercial:true});
 approval=loadApproval(env.STORE_COMMERCIAL_APPROVAL,{slug:STORE_SLUG,origin:STORE_ORIGIN,profile});
 stripeLive=commercialStripe({key:env.STORE_STRIPE_LIVE_KEY,secret:env.STORE_STRIPE_LIVE_WEBHOOK,origin:STORE_ORIGIN,approval});
 mailer=commercialMailer({...smtp,approval});
 await activate(db,{slug:STORE_SLUG,origin:STORE_ORIGIN,profile,approval,stripe:stripeLive});
 }else{
 profile=env.STORE_MERCHANT_TEST_PROFILE?loadProfile(env.STORE_MERCHANT_TEST_PROFILE):null;
 mailer=env.STORE_SMTP_TEST==='true'?testMailer({...smtp,allowed:(env.STORE_SMTP_ALLOWED||'').split(',')}):null;
 stripeTest=env.STORE_STRIPE_TEST==='true'?testStripe({key:env.STORE_STRIPE_TEST_KEY,secret:env.STORE_STRIPE_TEST_WEBHOOK,origin:STORE_ORIGIN}):null;
 }
 const server=createServer({db,slug:STORE_SLUG,origin:STORE_ORIGIN,allowedOrigins:(env.STORE_IMAGE_ORIGINS||'').split(',').filter(Boolean),sandbox:env.STORE_SANDBOX==='true',mediaDirectory:env.STORE_MEDIA_DIRECTORY||null,stripeTest,stripeLive,approval,mailer,profile});
 server.listen(Number(env.PORT||3000));
 }catch(e){await db.end();throw e;}
}
if(require.main===module)start().catch(()=>{console.error('Store startup rejected; check customer configuration');process.exitCode=1;});
module.exports={createServer,start};
