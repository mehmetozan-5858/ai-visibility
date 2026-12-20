'use strict';
const auth=require('./buyer-auth.cjs');
const admin=require('./sessions.cjs');
const {transaction}=require('./orders.cjs');
const order=require('./buyer-orders.cjs');
const {page}=require('./admin-render.cjs');
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hidden=(name,value)=>'<input type="hidden" name="'+e(name)+'" value="'+e(value)+'">';
function handler({db,origin,stripe}){
 let attempts=0,start=Date.now();
 return async({req,res,url,lang,store,respond})=>{
 const route=url.pathname;
 if(!route.startsWith('/buyer')&&route!=='/webhooks/stripe-test'&&route!=='/admin/buyer-orders'&&route!=='/admin/buyer-action')return false;
 const en=lang==='en',t=(a,b)=>en?a:b;
 const reply=(status,title,body)=>respond(status,page(title,body,lang));
 const err=status=>reply(status,t('Request unsuccessful','Anfrage fehlgeschlagen'),'<p>'+t('Check your information or try again.','Bitte prüfen Sie Ihre Angaben oder versuchen Sie es erneut.')+'</p>');
 const form=(path,body,label)=>'<form method="post" action="'+path+'?lang='+lang+'">'+body+'<button type="submit">'+e(label)+'</button></form>';
 const jump=path=>{res.writeHead(303,{Location:path});res.end();};
 const chunks=[];let n=0;
 if(req.method==='POST'){
 for await(const chunk of req){n+=chunk.length;if(n>(route==='/webhooks/stripe-test'?262144:32768)){res.writeHead(413);res.end();return true;}chunks.push(chunk);}
 }
 try{
 if(route==='/webhooks/stripe-test'){
 if(req.method!=='POST'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')){err(405);return true;}
 let event;try{event=stripe.verify(Buffer.concat(chunks),req.headers['stripe-signature']);}catch{err(400);return true;}
 try{await transaction(db,tx=>order.webhook(tx,store.id,event));respond(200,'ok','text/plain');}catch{respond(409,'Event not reconciled','text/plain');}
 return true;
 }
 if(req.method==='POST'&&(req.headers.origin!==origin||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type']||''))){err(403);return true;}
 const params=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
 if(new Set(params.keys()).size!==Array.from(params.keys()).length){err(400);return true;}
 const v=Object.fromEntries(params);
 if(route.startsWith('/admin/')){
 if(!await admin.session(db,store.id,req)){err(401);return true;}
 if(route==='/admin/buyer-orders'&&req.method==='GET'){
 const rows=(await db.query('SELECT * FROM buyer_orders WHERE store_id=$1 ORDER BY created_at DESC LIMIT 100',[store.id])).rows;
 const cards=rows.map(o=>'<section><p>'+e(o.id)+' · '+e(en?o.title_en:o.title_de)+' · '+e(o.status)+' '+e(o.tracking||'')+'</p>'+
 (o.status==='test_paid'?form('/admin/buyer-action',hidden('id',o.id)+hidden('action','ship')+'<label>'+t('Synthetic TEST tracking','Synthetische TEST-Sendungsnummer')+'<input name="tracking" required></label>',t('Record test shipment','Testversand erfassen')):'')+
 (['test_paid','refund_pending'].includes(o.status)?form('/admin/buyer-action',hidden('id',o.id)+hidden('action','refund'),t('Refund test payment','Testzahlung erstatten')):'')+'</section>').join('');
 reply(200,t('Buyer test orders','Käufer-Testbestellungen'),'<p>'+t('No real shipments or payments.','Keine echten Sendungen oder Zahlungen.')+'</p>'+cards);return true;
 }
 if(route==='/admin/buyer-action'&&req.method==='POST'){
 const result=v.action==='ship'?await order.ship(db,store.id,v.id,v.tracking):v.action==='refund'?await order.refund(db,store.id,v.id,stripe):null;
 if(!result){err(409);return true;}
 jump('/admin/buyer-orders?lang='+lang);return true;
 }
 err(404);return true;
 }
 const buyer=await auth.session(db,store.id,req);
 if(route==='/buyer'&&req.method==='GET'){
 if(!buyer){
 const fields='<label>'+t('Test username','Test-Benutzername')+'<input name="username" required minlength="3" maxlength="64" autocomplete="username"></label><label>'+t('Password','Passwort')+'<input name="password" type="password" minlength="14" maxlength="128" required></label>';
 reply(200,t('Buyer test account','Käufer-Testkonto'),'<p>'+t('Use synthetic data only. No verified real identity.','Nur synthetische Daten verwenden. Keine geprüfte echte Identität.')+'</p>'+form('/buyer/login',fields,t('Sign in','Anmelden'))+form('/buyer/register',fields,t('Create test account','Testkonto erstellen')));return true;
 }
 const rows=(await db.query('SELECT * FROM buyer_orders WHERE store_id=$1 AND buyer_id=$2 ORDER BY created_at DESC LIMIT 100',[store.id,buyer.id])).rows;
 const list=rows.map(o=>'<section><p>'+e(en?o.title_en:o.title_de)+' · '+e(o.size)+' × '+e(o.quantity)+' · '+e(new Intl.NumberFormat(en?'en-IE':'de-DE',{style:'currency',currency:'EUR'}).format(o.quantity*o.unit_price_cents/100))+'</p><p>'+e(o.status)+' '+e(o.tracking||'')+'</p>'+
 (['reserved','checkout_open'].includes(o.status)?form('/buyer/resume',hidden('id',o.id),t('Continue test checkout','Testzahlung fortsetzen')):'')+'</section>').join('');
 reply(200,t('My test orders','Meine Testbestellungen'),'<p>'+t('A checkout return does not confirm payment.','Die Rückkehr vom Checkout bestätigt keine Zahlung.')+'</p>'+list+form('/buyer/logout','',t('Sign out','Abmelden')));return true;
 }
 if(req.method==='POST'&&['/buyer/login','/buyer/register'].includes(route)){
 if(Date.now()-start>60000){attempts=0;start=Date.now();}
 if(++attempts>20){err(429);return true;}
 if(route==='/buyer/register'&&!await auth.register(db,store.id,v.username,v.password)){err(409);return true;}
 const token=await auth.login(db,store.id,v.username,v.password);
 if(!token){err(401);return true;}
 res.setHeader('Set-Cookie',auth.sessionCookie(token,28800));jump('/buyer?lang='+lang);return true;
 }
 if(!buyer){err(401);return true;}
 if(req.method==='POST'&&route==='/buyer/logout'){await auth.logout(db,store.id,req);res.setHeader('Set-Cookie',auth.sessionCookie());jump('/buyer?lang='+lang);return true;}
 if(req.method==='POST'&&['/buyer/checkout','/buyer/resume'].includes(route)){
 const location=route==='/buyer/checkout'?await order.checkout(db,store.id,buyer.id,v,stripe):await order.continueCheckout(db,store.id,buyer.id,v.id,stripe);
 const destination=new URL(location);if(destination.origin!=='https://checkout.stripe.com'||destination.username||destination.password)throw Error('Invalid checkout URL');
 jump(destination.href);return true;
 }
 err(404);return true;
 }catch{if(!res.headersSent)err(400);else res.end();return true;}
 };
}
module.exports={handler};
