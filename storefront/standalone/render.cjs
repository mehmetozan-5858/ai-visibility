'use strict';
const {randomUUID}=require('node:crypto');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function renderStore({name,products,language='de',sandbox=false}){
 const en=language==='en', lang=en?'en':'de';
 const cards=products.map(p=>{
 const title=en?p.title_en:p.title_de;
 const img=p.images?.[0];
 let src='';try{const u=new URL(img?.url);if(u.protocol==='https:')src=u.href;}catch{}
 return '<article>'+(src?'<img loading="lazy" src="'+esc(src)+'" alt="'+esc((en?img.alt_en:img.alt_de)||title)+'">':'')+'<h2>'+esc(title)+'</h2><p>'+esc(en?p.description_en:p.description_de)+'</p><strong>'+esc(new Intl.NumberFormat(en?'en-IE':'de-DE',{style:'currency',currency:'EUR'}).format(p.price_cents/100))+'</strong><p>'+esc((p.sizes||[]).join(' · '))+'</p>'+ (sandbox?'<form method="post" action="/sandbox/order?lang='+lang+'"><input type="hidden" name="productId" value="'+esc(p.id)+'"><input type="hidden" name="requestId" value="'+randomUUID()+'"><label>'+(en?'Size':'Größe')+' <select name="size">'+(p.sizes||[]).map(size=>'<option value="'+esc(size)+'">'+esc(size)+'</option>').join('')+'</select></label> <label>'+(en?'Quantity':'Menge')+' <input type="number" name="quantity" min="1" max="10" value="1" required></label> <button type="submit">'+(en?'Test order (no charge)':'Testbestellung (kostenlos)')+'</button></form>':'')+'</article>';
 }).join('');
 return '<!doctype html><html lang="'+lang+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(name)+'</title><style>*{box-sizing:border-box}body{margin:0;background:#f8f5ef;color:#25231f;font:16px system-ui,sans-serif}header{padding:24px 6%;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #ddd5ca}a{color:inherit;padding:10px}main{max-width:1440px;margin:auto;padding:5vw}h1{font:normal clamp(42px,8vw,100px) Georgia,serif;margin:0 0 32px}input,select,button{font:inherit;max-width:100%;padding:8px;margin:4px 0}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:24px}article img{width:100%;aspect-ratio:3/4;object-fit:contain;background:#eee9e0}h2{font:normal 23px Georgia,serif}article p{line-height:1.5;overflow-wrap:anywhere}footer{padding:30px 6%;border-top:1px solid #ddd5ca}</style></head><body><header><strong>'+esc(name)+'</strong><nav><a href="?lang=de" lang="de">DE</a><a href="?lang=en" lang="en">EN</a></nav></header><main><h1>'+ (en?'Collection':'Kollektion')+'</h1>'+ (sandbox?'<p>'+(en?'Sandbox only: no real payments or shipments.':'Nur Testbetrieb: keine echten Zahlungen oder Lieferungen.')+'</p>':'')+'<section>'+ (cards||'<p>'+(en?'Collection coming soon.':'Kollektion folgt.')+'</p>')+'</section></main><footer>'+esc(name)+'</footer></body></html>';
}
module.exports={renderStore};

