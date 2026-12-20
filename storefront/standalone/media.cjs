'use strict';
const {mkdir,writeFile,readFile}=require('node:fs/promises');
const {resolve}=require('node:path');
const {createHash}=require('node:crypto');
const MAX_IMAGE=5*1024*1024;
function imageType(bytes){
 if(bytes.length>=20&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.subarray(12,16).toString()==='IHDR')return {ext:'png',mime:'image/png'};
 if(bytes.length>=10&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217)return {ext:'jpg',mime:'image/jpeg'};
 throw Error('Only PNG and JPEG images are supported');
}
function mediaStore(root){
 if(!root||!require('node:path').isAbsolute(root))throw Error('Require absolute customer media directory');
 return {
 async put(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length>MAX_IMAGE)throw Error('Invalid image size');
 const {ext}=imageType(bytes);
 const id=createHash('sha256').update(bytes).digest('hex')+'.'+ext;
 await mkdir(root,{recursive:true,mode:0o700});
 try{await writeFile(resolve(root,id),bytes,{flag:'wx',mode:0o600});}catch(e){if(e.code!=='EEXIST')throw e;}
 return id;
 },
 async get(id){
 if(!/^[a-f0-9]{64}\.(png|jpg)$/.test(id))return null;
 try{
 const bytes=await readFile(resolve(root,id));
 if(bytes.length>MAX_IMAGE||createHash('sha256').update(bytes).digest('hex')!==id.split('.')[0])return null;
 const type=imageType(bytes);
 if(type.ext!==id.split('.')[1])return null;
 return {bytes,mime:type.mime};
 }catch{return null;}
 }
 };
}
module.exports={mediaStore,MAX_IMAGE};
