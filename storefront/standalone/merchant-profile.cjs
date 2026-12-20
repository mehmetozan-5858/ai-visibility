'use strict';
const {createHash}=require('node:crypto');
const {readFileSync,statSync}=require('node:fs');
const fields=['merchant','contact','legalNotice','privacy','terms','returns','shipping','tax'];
function validateProfile(input,{commercial=false}={}){
 if(input?.mode!==(commercial?'commercial':'synthetic-test')||input.country!=='DE'||!Number.isInteger(input.shippingCents)||input.shippingCents<0||input.shippingCents>100000)throw Error('Invalid German checkout policy profile');
 const profile={mode:input.mode,country:input.country,shippingCents:input.shippingCents};
 for(const lang of ['de','en']){
 const p=input[lang];if(!p||fields.some(k=>typeof p[k]!=='string'||!p[k].trim()||p[k].length>20000))throw Error('Complete bilingual merchant profile required');
 profile[lang]=Object.fromEntries(fields.map(k=>[k,p[k].trim()]));
 }
 if(commercial){if(input.pricesIncludeTax!==true)throw Error('Approved gross consumer prices required');profile.pricesIncludeTax=true;}
 const version=createHash('sha256').update(JSON.stringify(profile)).digest('hex');
 return Object.freeze({...profile,version});
}
function loadProfile(file,options){
 if(statSync(file).size>400000)throw Error('Merchant profile too large');
 return validateProfile(JSON.parse(readFileSync(file,'utf8')),options);
}
module.exports={validateProfile,loadProfile,fields};
