'use strict';
function endpoint(origin){
 const u=new URL(origin);
 if(u.protocol!=='https:'||u.origin!==origin||u.username||u.password)throw Error('Invalid customer origin');
 return u.origin+'/api/catalog';
}
function catalogResult(data){
 if(!data||typeof data.name!=='string'||!Array.isArray(data.products))throw Error('Invalid catalog');
 return {name:data.name,products:data.products.filter(p=>p&&typeof p.id==='string'&&typeof p.title_de==='string'&&typeof p.title_en==='string'&&Number.isSafeInteger(p.price_cents)&&p.price_cents>=0&&p.currency==='EUR').map(p=>({...p,images:(Array.isArray(p.images)?p.images:[]).filter(i=>{try{const u=new URL(i.url);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}}),sizes:(Array.isArray(p.sizes)?p.sizes:[]).filter(s=>typeof s==='string')}))};
}
module.exports={endpoint,catalogResult};
