import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {reportRecipient,customerReportDeliveryKey,createCustomerReportEmailHandler} from '../lib/customer-report-delivery.mjs';
const own='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
test('recipient requires matching verified credential for the same customer, without provisioning',async()=>{
 const db=new PGlite();try{
  const pool={query:(sql,args)=>db.query(sql,args)};assert.equal(await reportRecipient(pool,own),null);
  await db.exec(`CREATE TABLE client_credentials(client_id UUID,email TEXT);CREATE TABLE client_email_verifications(client_id UUID,email TEXT,verified_at TIMESTAMPTZ);
   INSERT INTO client_credentials VALUES('${own}','own@example.org');INSERT INTO client_email_verifications VALUES('${other}','own@example.org',NOW()),('${own}','different@example.org',NOW())`);
  assert.equal(await reportRecipient(pool,own),null);
  await db.query('INSERT INTO client_email_verifications VALUES($1,$2,NOW())',[own,'OWN@example.org']);
  assert.equal(await reportRecipient(pool,own),'own@example.org');
 }finally{await db.close()}
});
function fixture(changes={}){
 const sends=[],reads=[];
 const dependencies={guard:async()=>null,authorize:async()=>({clientId:own}),getAccount:async()=>({client:{id:own,name:'Fixture'},scans:[]}),getAccess:async()=>({allowed:true,kind:'pilot',email:'own@example.org'}),getPool:()=>({}),getRecipient:async(_pool,id)=>{reads.push(id);return 'own@example.org'},readComparisons:async(_pool,id)=>[{clientId:id,query:'fixture',results:[]}],buildReport:async()=>new Response('fixture PDF'),deliver:async(key,payload)=>{sends.push({key,payload});return {duplicate:false}},settings:()=>({RESEND_API_KEY:'fixture',RESEND_FROM_EMAIL:'reports@example.org'}),...changes};
 const handler=createCustomerReportEmailHandler(dependencies);
 const request=body=>new Request('https://example.org/api/client-portal/report/email',{method:'POST',body:JSON.stringify(body??{confirmSendReport:true}),headers:{'content-type':'application/json'}});
 return {handler,sends,reads,request};
}
test('explicit request sends only to own verified address with PDF attachment and reports acceptance accurately',async()=>{
 const f=fixture(),r=await f.handler(f.request());assert.equal(r.status,200);assert.deepEqual(f.reads,[own]);
 assert.deepEqual(f.sends[0].payload.to,['own@example.org']);assert.equal(Buffer.from(f.sends[0].payload.attachments[0].content,'base64').toString(),'fixture PDF');
 assert.equal((await r.json()).status,'provider-accepted');assert.match(r.headers.get('cache-control'),/private.*no-store/);
});
test('foreign selectors, missing auth/access/configuration/recipient/report never send',async()=>{
 const variants=[{authorize:async()=>null},{getAccess:async()=>({allowed:false})},{settings:()=>({})},{getRecipient:async()=>null},{getAccess:async()=>({allowed:true,kind:'pilot',email:'other@example.org'})},{readComparisons:async()=>[]}];
 for(const config of variants){const f=fixture(config);assert.ok((await f.handler(f.request())).status>=400);assert.equal(f.sends.length,0)}
 const f=fixture();assert.equal((await f.handler(f.request({confirmSendReport:true,to:'other@example.org'}))).status,400);assert.equal(f.sends.length,0);assert.deepEqual(f.reads,[]);
});
test('same snapshot and mailbox keep one delivery key; new recipient or report gets a distinct key',()=>{
 const data={clientId:own,email:'own@example.org',report:{query:'fixture'}};
 assert.equal(customerReportDeliveryKey(data),customerReportDeliveryKey({...data}));
 assert.notEqual(customerReportDeliveryKey(data),customerReportDeliveryKey({...data,email:'other@example.org'}));
 assert.notEqual(customerReportDeliveryKey(data),customerReportDeliveryKey({...data,report:{query:'new'}}));
});

test('historical scored scans no longer hide newer AI answers from report delivery',async()=>{
 const builds=[];let reads=0;
 const newer={clientId:own,query:'New question',results:[{provider:'gemini',status:'answer-received-unverified',answer:'New answer'}]};
 const f=fixture({getAccount:async()=>({client:{id:own},scans:[{status:'completed',score:42}]}),readComparisons:async(_pool,id)=>{assert.equal(id,own);reads++;return [newer]},buildReport:async data=>{builds.push(data);return new Response('PDF')}});
 assert.equal((await f.handler(f.request())).status,200);assert.equal(reads,1);
 assert.deepEqual(builds[0].comparisons,[newer]);assert.equal(builds[0].allScans.length,1);
 assert.equal(builds[0].comparisonEvidenceUnavailable,false);
});
test('comparison outage is explicit when historical scans exist; without scans no email is sent',async()=>{
 for(const hasScan of [true,false]){
  const builds=[];const f=fixture({getAccount:async()=>({client:{id:own},scans:hasScan?[{status:'completed',score:42}]:[]}),readComparisons:async()=>{throw Error('private-driver-data')},buildReport:async data=>{builds.push(data);return new Response('PDF')}});
  const response=await f.handler(f.request());assert.equal(response.status,hasScan?200:503);
  assert.equal(f.sends.length,hasScan?1:0);
  if(hasScan){assert.equal(builds[0].comparisonEvidenceUnavailable,true);assert.deepEqual(builds[0].comparisons,[])}
 }
});

test('verified ZERA pilot email receives the same dated eight-channel appendix as download; no other customer does',async()=>{
 const {buildZeraChannelReport,zeraInstagram}=await import('../lib/zera-channel-report.mjs');
 const {buildReportResponse}=await import('../lib/report-pdf.js');
 const {PDFDocument}=await import('pdf-lib');
 const env={RESEND_API_KEY:'fixture',RESEND_FROM_EMAIL:'reports@example.org',ZERA_CHANNEL_REPORT_CLIENT_ID:own};
 const reportInputs=[];
 const comparison={clientId:own,query:'Fixture comparison',createdAt:'2026-12-13T00:00:00Z',results:[{provider:'gemini',status:'answer-received-unverified',answer:'Fixture answer'}]};
 for(const [configuredClientId,kind,recordId,present] of [[own,'pilot',own,true],[other,'pilot',own,false],[own,'paid',own,false],[own,'pilot',other,false]]){
  const f=fixture({
   settings:()=>({...env,ZERA_CHANNEL_REPORT_CLIENT_ID:configuredClientId}),
   getAccount:async()=>({client:{id:recordId,name:'ZERA Clothing',plan:'Pilot'},scans:[]}),
   getAccess:async()=>({allowed:true,kind,email:'own@example.org'}),
   readComparisons:async()=>[comparison],
   buildReport:async input=>{reportInputs.push(input);return buildReportResponse({...input,clients:[{...input.clients[0],id:own}]})}
  });
  assert.equal((await f.handler(f.request())).status,200);
  const input=reportInputs.at(-1);
  assert.deepEqual(input.zeraReview,present?buildZeraChannelReport(zeraInstagram):undefined);
  if(present){
   assert.equal(input.zeraReview.findings.length,8);
   assert.match(input.zeraReview.reviewScope,/Sonraki yanıtlar/);
   const attached=await PDFDocument.load(Buffer.from(f.sends[0].payload.attachments[0].content,'base64'));
   const download=await buildReportResponse(input);
   assert.equal(attached.getPageCount(),(await PDFDocument.load(await download.arrayBuffer())).getPageCount());
  }
 }
});


test('generic report email matches the downloadable PDF through provider failure, retry and deduplication',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {PDFDocument,PDFArray,decodePDFRawStream}=await import('pdf-lib');
 const {buildReportResponse}=await import('../lib/report-pdf.js');
 const {measuredScans}=await import('../lib/dashboard-snapshot.js');
 const source=async file=>(await readFile(new URL(file,import.meta.url),'utf8'))
   .replace(/^import .*;\s*$/gm,'').replace(/^export /gm,'');
 const db=new PGlite();try{
  const pool={
   query:(...args)=>db.query(...args),
   connect:async()=>({release:()=>{},query:async(sql,args)=>sql.includes('pg_try_advisory_lock')
     ?{rows:[{acquired:true}]}
     :sql.includes('pg_advisory_unlock')?{rows:[]}:db.query(sql,args)})
  };
  const deliverOnce=new Function('databasePool','getDatabaseUrl','initializeSchema',
   await source('../lib/email-delivery.js')+';return deliverOnce;')(
    ()=>pool,()=> 'isolated',async(p,_name,init)=>init(p));
  const account={client:{id:own,name:'Genel Test Müşterisi',status:'active',domain:'fixture.invalid'},scans:[
   {status:'completed',score:42,createdAt:'2026-12-16T12:00:00Z',results:[]}
  ]};
  const comparison=async()=>[];
  const access=async()=>({allowed:true,kind:'paid'});
  const get=new Function('cookies','verifyClientToken','getClientAccount','buildReportResponse','customerAccess',
    'readCustomerComparisonReport','databasePool','getDatabaseUrl','measuredScans','zeraAppendixForCustomerReport',
    await source('../app/api/client-portal/report/route.js')+';return GET;')(
     async()=>({get:()=>null}),async()=>({clientId:own}),async()=>account,buildReportResponse,access,
     comparison,()=>pool,()=> 'isolated',measuredScans,()=>null);
  const getRes=await get(new Request('https://example.org/api/client-portal/report?download=1'));
  assert.equal(getRes.status,200);
  const download=await PDFDocument.load(await getRes.arrayBuffer());
  const batches=[];
  const f=fixture({getPool:()=>pool,getAccount:async()=>account,getAccess:access,readComparisons:comparison,
    buildReport:buildReportResponse,deliver:(key,payload,finalize)=>deliverOnce(key,payload,finalize,{
      pool,send:async(k,p)=>{batches.push({key:k,payload:p});if(batches.length===1)throw Error('synthetic-provider-failure');return {id:'fixture-provider-id'};}
    })});
  assert.equal((await f.handler(f.request())).status,503);
  assert.equal(batches.length,1);
  const sent=await f.handler(f.request());
  assert.equal(sent.status,200);
  assert.deepEqual(await sent.json(),{ok:true,status:'provider-accepted',duplicate:false,
    message:'Rapor e-posta sağlayıcısına iletildi; gelen kutusuna teslim henüz doğrulanmadı.'});
  const repeated=await f.handler(f.request());
  assert.equal((await repeated.json()).duplicate,true);
  assert.equal(batches.length,2);
  assert.deepEqual(batches[1],batches[0]);
  const received=await PDFDocument.load(Buffer.from(batches[1].payload.attachments[0].content,'base64'));
  const pageContent=pdf=>pdf.getPages().map(page=>{
   const contents=page.node.Contents();
   const streams=contents instanceof PDFArray?contents.asArray().map(ref=>pdf.context.lookup(ref)):[contents];
   return streams.map(stream=>Buffer.from(decodePDFRawStream(stream).decode()).toString('hex'));
  });
  assert.equal(received.getPageCount(),download.getPageCount());
  const streams=pageContent(download);
  assert.ok(streams.length>0);
  assert.deepEqual(pageContent(received),streams);
 }finally{await db.close();}
});
