import {appendFileSync} from 'node:fs';
const real=globalThis.fetch;
globalThis.fetch=async function(input,init){
 const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
 if(url.href==='https://api.resend.com/emails'){
  if(process.env.RESEND_API_KEY!=='isolated-fixture-no-real-key'||!process.env.AV_CAPTURE||init?.method!=='POST')
   throw Error('Unexpected fixture transport request');
  const p=JSON.parse(init.body);
  if(p.to?.length!==1||p.to[0]!=='own@example.test'||p.from!=='reports@example.test')throw Error('Non-fixture mail request refused');
  appendFileSync(process.env.AV_CAPTURE,JSON.stringify(p)+'\n');
  return Response.json({id:'local-fixture-accepted'});
 }
 if(!['127.0.0.1','localhost'].includes(url.hostname))throw Error('External fetch blocked by fixture');
 return real(input,init);
};
