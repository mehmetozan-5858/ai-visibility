'use strict';
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function page(title,body,lang){
 return '<!doctype html><html lang="'+lang+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+e(title)+'</title><style>body{font:16px system-ui;margin:0;background:#f5f4f0;color:#25231f}main{max-width:960px;margin:auto;padding:24px}section,form.card{background:white;border:1px solid #ddd;padding:20px;margin:16px 0;border-radius:8px}form{display:flex;flex-wrap:wrap;gap:12px;align-items:end;margin:12px 0}label{display:grid;gap:4px;flex:1;min-width:140px}input,textarea,button,select{font:inherit;padding:10px;border:1px solid #aaa;border-radius:5px;min-width:0}button{background:#25352e;color:white;cursor:pointer}a{color:#25352e}h1,h2{margin:12px 0}nav{display:flex;gap:12px}textarea{min-height:70px}</style></head><body><main><nav><a href="/?lang='+lang+'">'+(lang==='en'?'Store':'Shop')+'</a><a href="?lang=de">DE</a><a href="?lang=en">EN</a></nav><h1>'+e(title)+'</h1>'+body+'</main></body></html>';
}
const hidden=(k,v)=>'<input type="hidden" name="'+e(k)+'" value="'+e(v)+'">';
const field=(name,label,value='',type='text',required=true)=>'<label>'+e(label)+'<input name="'+e(name)+'" type="'+type+'" value="'+e(value)+'" '+(required?'required':'')+'></label>';
const area=(name,label,value)=>'<label>'+e(label)+'<textarea name="'+name+'">'+e(value)+'</textarea></label>';
const btn=t=>'<button type="submit">'+e(t)+'</button>';
const form=(action,lang,content)=>'<form method="post" action="/admin/'+action+'?lang='+lang+'">'+content+'</form>';
function loginPage(lang){const en=lang==='en';return page(en?'Admin sign in':'Verwaltung anmelden',form('login',lang,field('username',en?'Username':'Benutzername')+field('password',en?'Password':'Passwort','','password')+btn(en?'Sign in':'Anmelden')),lang);}
function adminPage({products,variants,images,orders,lang,sandbox,uploadEnabled=false}){
 const en=lang==='en', t=(a,b)=>en?a:b;
 const productFields=p=>field('title_de','Titel DE',p.title_de)+field('title_en','Title EN',p.title_en)+area('description_de','Beschreibung DE',p.description_de)+area('description_en','Description EN',p.description_en)+field('price_cents',t('Price (EUR cents)','Preis (Eurocent)'),p.price_cents,'number',false);
 const cards=products.map(p=>'<section><h2>'+e(en?p.title_en:p.title_de)+'</h2><p>'+t('Published: ','Sichtbar: ')+(p.published?t('yes','ja'):t('no','nein'))+'</p>'+
 form('update',lang,hidden('id',p.id)+productFields(p)+btn(t('Save','Speichern')))+
 '<p>'+e(variants.filter(v=>v.product_id===p.id).map(v=>v.size+': '+v.stock).join(' · '))+'</p>'+
 form('stock',lang,hidden('id',p.id)+field('size',t('Size','Größe'))+field('stock',t('Stock','Bestand'),'','number')+btn(t('Set stock','Bestand speichern')))+
 (uploadEnabled?'<form method="post" enctype="multipart/form-data" action="/admin/upload?lang='+lang+'">'+hidden('id',p.id)+'<label>'+t('Upload PNG or JPEG (max 5 MB)','PNG oder JPEG hochladen (max. 5 MB)')+'<input type="file" name="photo" accept="image/png,image/jpeg" required></label>'+field('alt_de','Alternativtext DE','','text',false)+field('alt_en','Alt text EN','','text',false)+btn(t('Upload','Hochladen'))+'</form>':'')+
 form('image',lang,hidden('id',p.id)+field('url',t('Approved storage URL','Freigegebene Speicher-URL'),'','url')+field('alt_de','Alternativtext DE','', 'text',false)+field('alt_en','Alt text EN','','text',false)+btn(t('Register image','Bild registrieren')))+
 images.filter(i=>i.product_id===p.id).map(i=>'<div>'+e(i.image_url)+' '+(i.approved?t('Approved','Freigegeben'):form('approve',lang,hidden('id',i.id)+btn(t('Approve','Freigeben'))))+form('remove-image',lang,hidden('id',i.id)+btn(t('Remove reference','Bildverweis entfernen')))+'</div>').join('')+
 form(p.published?'hide':'publish',lang,hidden('id',p.id)+btn(p.published?t('Hide','Ausblenden'):t('Publish to catalog','Im Katalog anzeigen')) )+'</section>').join('');
 const orderList=sandbox?'<section><h2>'+t('Sandbox orders – no real payments','Testbestellungen – keine echten Zahlungen')+'</h2>'+orders.map(o=>'<p>'+e(o.id)+' · '+e(en?o.title_en:o.title_de)+' · '+e(o.size)+' × '+e(o.quantity)+' · '+e(o.status)+' '+e(o.tracking||'')+'</p>'+ (o.status==='sandbox_pending'?form('order',lang,hidden('id',o.id)+hidden('action','pay')+btn(t('Simulate payment','Zahlung simulieren')))+form('order',lang,hidden('id',o.id)+hidden('action','cancel')+btn(t('Cancel test','Test stornieren'))):o.status==='sandbox_paid'?form('order',lang,hidden('id',o.id)+hidden('action','ship')+field('tracking',t('Test tracking number','Test-Sendungsnummer'))+btn(t('Simulate shipping','Versand simulieren'))):'')).join('')+'</section>':'';
 return page(t('Store administration','Shop-Verwaltung'),form('logout',lang,btn(t('Sign out','Abmelden')))+'<section><h2>'+t('New product','Neues Produkt')+'</h2>'+form('create',lang,productFields({})+btn(t('Create','Erstellen')))+'</section>'+cards+orderList,lang);
}
module.exports={loginPage,adminPage,page};
