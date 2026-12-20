'use strict';
const auth=require('./buyer-auth.cjs');
const admin=require('./sessions.cjs');
const {transaction}=require('./orders.cjs');
const order=require('./buyer-orders.cjs');
const cart=require('./cart.cjs');
const identity=require('./buyer-identity.cjs');
const {randomUUID}=require('node:crypto');
const {page}=require('./admin-render.cjs');
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hidden=(name,value)=>'<input type="hidden" name="'+e(name)+'" value="'+e(value)+'">';
function handler({db,origin,stripe,mailer=null,profile=null}){
 const live=stripe.mode==='live',mode=live?'live':'test',paid=live?'paid':'test_paid',webhookRoute=live?'/webhooks/stripe-live':'/webhooks/stripe-test';
 let attempts=0,start=Date.now();
 return async({req,res,url,lang,store,respond})=>{
 const route=url.pathname;
 if(!route.startsWith('/buyer')&&route!=='/policies'&&route!==webhookRoute&&route!=='/admin/buyer-orders'&&route!=='/admin/buyer-action')return false;
 const en=lang==='en',t=(a,b)=>en?a:b, m=(a,b,c,d)=>live?t(c,d):t(a,b);
 const reply=(status,title,body)=>respond(status,page(title,body,lang));
 const err=status=>reply(status,t('Request unsuccessful','Anfrage fehlgeschlagen'),'<p>'+t('Check your information or try again.','Bitte prüfen Sie Ihre Angaben oder versuchen Sie es erneut.')+'</p>');
 const form=(path,body,label)=>'<form method="post" action="'+path+'?lang='+lang+'">'+body+'<button type="submit">'+e(label)+'</button></form>';
 const jump=path=>{res.writeHead(303,{Location:path});res.end();};
 const chunks=[];let n=0;
 if(req.method==='POST'){
 for await(const chunk of req){n+=chunk.length;if(n>(route===webhookRoute?262144:32768)){res.writeHead(413);res.end();return true;}chunks.push(chunk);}
 }
 try{
 if(route===webhookRoute){
 if(req.method!=='POST'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')){err(405);return true;}
 let event;try{event=stripe.verify(Buffer.concat(chunks),req.headers['stripe-signature']);}catch{err(400);return true;}
 try{await transaction(db,tx=>order.webhook(tx,store.id,event,mode));respond(200,'ok','text/plain');}catch{respond(409,'Event not reconciled','text/plain');}
 return true;
 }
 if(req.method==='POST'&&(req.headers.origin!==origin||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type']||''))){err(403);return true;}
 const params=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
 if(new Set(params.keys()).size!==Array.from(params.keys()).length){err(400);return true;}
 const v=Object.fromEntries(params);
 if(route==='/policies'&&req.method==='GET'&&profile){
 const p=profile[lang],labels={merchant:t('Merchant','Händler'),contact:t('Contact','Kontakt'),legalNotice:t('Legal notice','Impressum'),privacy:t('Privacy','Datenschutz'),terms:t('Terms','Bedingungen'),returns:t('Returns','Widerruf / Rückgabe'),shipping:t('Shipping','Versand'),tax:t('Tax information','Steuerangaben')};
 reply(200,m('Synthetic merchant policies','Synthetische Händlerbedingungen','Merchant policies','Händlerbedingungen'),'<p>'+m('Test only; not legally approved for commercial use.','Nur Test; keine rechtliche Freigabe für den Handel.','Merchant information','Händlerangaben')+'</p>'+Object.entries(labels).map(([key,label])=>'<section><h2>'+e(label)+'</h2><p style="white-space:pre-wrap">'+e(p[key])+'</p></section>').join(''));return true;
 }
 if(route.startsWith('/admin/')){
 if(!await admin.session(db,store.id,req)){err(401);return true;}
 if(route==='/admin/buyer-orders'&&req.method==='GET'){
 const rows=(await db.query('SELECT * FROM buyer_orders WHERE store_id=$1 AND payment_mode=$2 ORDER BY created_at DESC LIMIT 100',[store.id,mode])).rows;
 const details=new Map(await Promise.all(rows.map(async o=>[o.id,await order.linesFor(db,store.id,o.id)])));
 const cards=rows.map(o=>'<section><p>'+e(o.id)+' · '+e(details.get(o.id).map(l=>(en?l.title_en:l.title_de)+' × '+l.quantity).join(' / '))+' · '+e(Number(o.total_cents)/100)+' EUR · '+e(o.status)+' '+e(o.tracking||'')+'</p>'+
 (live&&o.shipping_address_json?'<p style="white-space:pre-wrap">'+e(Object.values(JSON.parse(o.shipping_address_json)).join(' · '))+'</p>':'')+
 (o.status==='checkout_open'?form('/admin/buyer-action',hidden('id',o.id)+hidden('action','sync'),m('Check test payment status','Testzahlungsstatus prüfen','Check payment status','Zahlungsstatus prüfen')):'')+
 (o.status===paid?form('/admin/buyer-action',hidden('id',o.id)+hidden('action','ship')+(live?'<label><input type="checkbox" name="confirm" value="yes" required>'+t('Confirm actual dispatch','Tatsächlichen Versand bestätigen')+'</label>':'')+'<label>'+m('Synthetic TEST tracking','Synthetische TEST-Sendungsnummer','Carrier tracking number (already dispatched)','Sendungsnummer (bereits versandt)')+'<input name="tracking" required></label>',m('Record test shipment','Testversand erfassen','Record dispatch','Versand erfassen')):'')+
 ([paid,'refund_pending'].includes(o.status)?form('/admin/buyer-action',hidden('id',o.id)+hidden('action','refund')+(live?'<label><input type="checkbox" name="confirm" value="yes" required>'+t('Confirm full refund and available inventory','Vollständige Erstattung und verfügbaren Bestand bestätigen')+'</label>':''),m('Refund test payment','Testzahlung erstatten','Refund full payment and restock','Zahlung vollständig erstatten und Bestand zurückbuchen')):'')+'</section>').join('');
 reply(200,m('Buyer test orders','Käufer-Testbestellungen','Customer orders','Kundenbestellungen'),'<p>'+m('No real shipments or payments.','Keine echten Sendungen oder Zahlungen.','Live orders. Record only confirmed carrier dispatch; refunds move real money.','Live-Bestellungen. Nur erfolgten Versand erfassen; Erstattungen bewegen echtes Geld.')+'</p>'+cards);return true;
 }
 if(route==='/admin/buyer-action'&&req.method==='POST'){
 if(live&&['ship','refund'].includes(v.action)&&v.confirm!=='yes'){err(400);return true;}
 const result=v.action==='ship'?await order.ship(db,store.id,v.id,v.tracking,mode):v.action==='refund'?await order.refund(db,store.id,v.id,stripe):v.action==='sync'?await order.reconcile(db,store.id,v.id,stripe):null;
 if(!result){err(409);return true;}
 jump('/admin/buyer-orders?lang='+lang);return true;
 }
 err(404);return true;
 }
 const buyer=await auth.session(db,store.id,req);
 const emailField='<label>'+m('Approved test email','Freigegebene Test-E-Mail','Email','E-Mail')+'<input name="email" type="email" required maxlength="254"></label>';
 const generic=()=>reply(200,t('Request received','Anfrage erhalten'),'<p>'+m('If the account is eligible, a test email will be sent.','Wenn das Konto berechtigt ist, wird eine Test-E-Mail gesendet.','If eligible, an email will be sent.','Wenn berechtigt, wird eine E-Mail gesendet.')+'</p>');
 const throttle=()=>{if(Date.now()-start>60000){attempts=0;start=Date.now();}return ++attempts<=20;};
 if(mailer&&req.method==='GET'&&['/buyer/verify','/buyer/reset'].includes(route)){
 const token=url.searchParams.get('token');if(!/^[a-f0-9]{64}$/.test(token||'')){err(400);return true;}
 reply(200,m('Confirm test account action','Testkonto-Aktion bestätigen','Confirm account action','Konto-Aktion bestätigen'),form(route,hidden('token',token)+(route.endsWith('reset')?'<label>'+t('New password','Neues Passwort')+'<input name="password" type="password" required minlength="14" maxlength="128"></label>':''),t('Confirm','Bestätigen')));return true;
 }
 if(mailer&&req.method==='POST'&&['/buyer/request-reset','/buyer/resend-verification'].includes(route)){
 if(!throttle()){err(429);return true;}
 if(mailer.allows(v.email))try{await identity.issue(db,store.id,v.email,route.endsWith('reset')?'reset':'verify',mailer,origin);}catch{}
 generic();return true;
 }
 if(mailer&&req.method==='POST'&&['/buyer/verify','/buyer/reset'].includes(route)){
 if(!throttle()){err(429);return true;}
 await identity.consume(db,store.id,v.token,route.endsWith('reset')?'reset':'verify',v.password);
 if(route.endsWith('reset'))res.setHeader('Set-Cookie',auth.sessionCookie());
 jump('/buyer?lang='+lang);return true;
 }
 if(route==='/buyer'&&req.method==='GET'){
 if(!buyer){
 const fields='<label>'+m('Test username','Test-Benutzername','Username','Benutzername')+'<input name="username" required minlength="3" maxlength="64" autocomplete="username"></label><label>'+t('Password','Passwort')+'<input name="password" type="password" minlength="14" maxlength="128" required></label>';
 reply(200,m('Buyer test account','Käufer-Testkonto','Customer account','Kundenkonto'),'<p>'+m('Use synthetic data only. No verified real identity.','Nur synthetische Daten verwenden. Keine geprüfte echte Identität.','Sign in or register to shop.','Anmelden oder registrieren.')+'</p>'+form('/buyer/login',fields,t('Sign in','Anmelden'))+form('/buyer/register',fields+(mailer?emailField:''),m('Create test account','Testkonto erstellen','Create account','Konto erstellen'))+(mailer?form('/buyer/request-reset',emailField,t('Reset password','Passwort zurücksetzen'))+form('/buyer/resend-verification',emailField,t('Resend verification','Bestätigung erneut senden')):''));return true;
 }
 const rows=(await db.query('SELECT * FROM buyer_orders WHERE store_id=$1 AND buyer_id=$2 AND payment_mode=$3 ORDER BY created_at DESC LIMIT 100',[store.id,buyer.id,mode])).rows;
 const orderLines=new Map(await Promise.all(rows.map(async o=>[o.id,await order.linesFor(db,store.id,o.id)])));
 const items=await cart.list(db,store.id,buyer.id);
 const currency=new Intl.NumberFormat(en?'en-IE':'de-DE',{style:'currency',currency:'EUR'});
 const cartRows=items.map(i=>'<section><p>'+e(en?i.title_en:i.title_de)+' · '+e(i.size)+' · '+e(currency.format(i.quantity*(i.price_cents||0)/100))+'</p>'+
 form('/buyer/cart',hidden('productId',i.product_id)+hidden('size',i.size)+'<label>'+t('Quantity (0 removes)','Menge (0 entfernt)')+'<input type="number" name="quantity" value="'+e(i.quantity)+'" min="0" max="10" required></label>',t('Update','Aktualisieren'))+'</section>').join('');
 const complete=items.length&&items.every(i=>i.published&&i.has_image&&i.price_cents>0&&i.stock>=i.quantity)&&(!mailer||buyer.email_verified_at);
 const cartBody='<h2>'+t('Cart','Warenkorb')+'</h2>'+cartRows+(complete?'<p>'+e(currency.format((items.reduce((sum,i)=>sum+i.price_cents*i.quantity,0)+(profile?.shippingCents||0))/100))+'</p>'+form('/buyer/cart-checkout',hidden('requestId',randomUUID())+(profile?'<p>'+t('Shipping to Germany: ','Versand nach Deutschland: ')+e(currency.format(profile.shippingCents/100))+' · '+e(profile[lang].tax)+'</p><a href="/policies?lang='+lang+'">'+m('Test merchant policies','Test-Händlerbedingungen','Merchant policies','Händlerbedingungen')+'</a>'+hidden('policyVersion',profile.version)+'<label><input type="checkbox" name="acceptPolicy" value="yes" required>'+m('Confirm test policies (no real payment)','Testbedingungen bestätigen (keine echte Zahlung)','Accept current terms and review total','Aktuelle Bedingungen bestätigen und Gesamtpreis prüfen')+'</label>':''),m('Test checkout','Testzahlung','Continue to secure checkout','Weiter zur sicheren Zahlung')):'')+
 (mailer&&!buyer.email_verified_at?'<p>'+t('Verify your email before checkout.','Bestätigen Sie Ihre E-Mail vor dem Checkout.')+'</p>'+form('/buyer/resend-verification',hidden('email',buyer.email||''),t('Resend verification','Bestätigung erneut senden')):'');

 const list=rows.map(o=>'<section><p>'+e(en?o.title_en:o.title_de)+' · '+e(orderLines.get(o.id).map(l=>(en?l.title_en:l.title_de)+' · '+l.size+' × '+l.quantity).join(' / '))+' · '+e(currency.format(Number(o.total_cents)/100))+'</p><p>'+e(o.status)+' '+e(o.tracking||'')+'</p>'+
 (o.status==='checkout_open'?form('/buyer/cancel',hidden('id',o.id),m('Cancel unpaid test order','Unbezahlte Testbestellung stornieren','Cancel unpaid order','Unbezahlte Bestellung stornieren')):'')+
 (['reserved','checkout_open'].includes(o.status)?form('/buyer/resume',hidden('id',o.id),m('Continue test checkout','Testzahlung fortsetzen','Continue checkout','Zahlung fortsetzen')):'')+'</section>').join('');
 reply(200,m('My test orders','Meine Testbestellungen','My orders','Meine Bestellungen'),'<p>'+t('A checkout return does not confirm payment.','Die Rückkehr vom Checkout bestätigt keine Zahlung.')+'</p>'+cartBody+list+form('/buyer/logout','',t('Sign out','Abmelden')));return true;
 }
 if(req.method==='POST'&&['/buyer/login','/buyer/register'].includes(route)){
 if(!throttle()){err(429);return true;}
 if(route==='/buyer/register'){
 const email=mailer?identity.normalizeEmail(v.email):null;
 if(mailer&&(!email||!mailer.allows(email))){err(400);return true;}
 if(!await auth.register(db,store.id,v.username,v.password,email)){err(409);return true;}
 if(mailer)try{await identity.issue(db,store.id,email,'verify',mailer,origin);}catch{}
 }
 const token=await auth.login(db,store.id,v.username,v.password);
 if(!token){err(401);return true;}
 res.setHeader('Set-Cookie',auth.sessionCookie(token,28800));jump('/buyer?lang='+lang);return true;
 }
 if(!buyer){err(401);return true;}
 if(req.method==='POST'&&route==='/buyer/logout'){await auth.logout(db,store.id,req);res.setHeader('Set-Cookie',auth.sessionCookie());jump('/buyer?lang='+lang);return true;}
 if(req.method==='POST'&&route==='/buyer/cancel'){await order.reconcile(db,store.id,v.id,stripe,{buyer:buyer.id,cancel:true});jump('/buyer?lang='+lang);return true;}
 if(req.method==='POST'&&route==='/buyer/cart'){await cart.setItem(db,store.id,buyer.id,v);jump('/buyer?lang='+lang);return true;}
 if(req.method==='POST'&&['/buyer/checkout','/buyer/cart-checkout','/buyer/resume'].includes(route)){
 if(live&&route==='/buyer/checkout'){err(403);return true;}
 if(mailer&&!buyer.email_verified_at){err(403);return true;}
 const location=route!=='/buyer/resume'?await order.checkout(db,store.id,buyer.id,v,stripe,route==='/buyer/cart-checkout',profile):await order.continueCheckout(db,store.id,buyer.id,v.id,stripe);
 const destination=new URL(location);if(destination.origin!=='https://checkout.stripe.com'||destination.username||destination.password)throw Error('Invalid checkout URL');
 jump(destination.href);return true;
 }
 err(404);return true;
 }catch{if(!res.headersSent)err(400);else res.end();return true;}
 };
}
module.exports={handler};
