'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {endpoint,catalogResult,productUrl}=require('./catalog.cjs');
test('customer origin and catalog validation',()=>{
 assert.equal(endpoint('https://store.example'),'https://store.example/api/catalog');
 const id='00000000-0000-0000-0000-000000000001';
 assert.equal(productUrl('https://store.example',id,'en'),'https://store.example/?product='+id+'&lang=en');
 assert.throws(()=>productUrl('https://store.example','https://evil.example','en'));
 for(const x of ['http://store.example','https://store.example/path','https://user:pass@store.example','https://store.example/'])assert.throws(()=>endpoint(x));
 const p={id:'synthetic',title_de:'Jacke',title_en:'Jacket',price_cents:1200,currency:'EUR',images:[{url:'http://invalid.example'},{url:'https://storage.example/item.jpg'}],sizes:['M',3]};
 const result=catalogResult({name:'Synthetic',products:[p,{...p,price_cents:-1},{...p,currency:'USD'}]});
 assert.equal(result.products.length,1);
 assert.equal(result.products[0].images.length,1);
 assert.deepEqual(result.products[0].sizes,['M']);
 assert.throws(()=>catalogResult({products:[]}));
});
