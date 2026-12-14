import {PGlite} from '@electric-sql/pglite';
import {PGLiteSocketServer} from '@electric-sql/pglite-socket';
import {spawn,execFileSync} from 'node:child_process';
import {randomUUID,randomBytes,scryptSync} from 'node:crypto';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:net';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
const root=fileURLToPath(new URL('../../',import.meta.url));
const listener=createServer();
await new Promise((ok,fail)=>listener.once('error',fail).listen(0,'127.0.0.1',ok));
const httpPort=listener.address().port;
await new Promise(ok=>listener.close(ok));
const origin='http://127.0.0.1:'+httpPort;
const db=await PGlite.create();
const sql=new PGLiteSocketServer({db,port:0,host:'127.0.0.1',maxConnections:12});
await sql.start();
const mail=(process.argv[2]==='--fixture-mail');
const scratch=mkdtempSync(join(tmpdir(),'av-built-fixture-'));
const capture=join(scratch,'captured.jsonl');
const own=randomUUID(),other=randomUUID(),salt=randomBytes(16);
const password='Local-fixture-'+randomBytes(12).toString('hex');
const hash='scrypt$'+salt.toString('hex')+'$'+scryptSync(password,salt,64).toString('hex');
await db.exec(`
CREATE TABLE clients(id UUID PRIMARY KEY,name TEXT NOT NULL,domain TEXT NOT NULL,plan TEXT NOT NULL,competitors JSONB NOT NULL DEFAULT '[]',status TEXT NOT NULL DEFAULT 'active',created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE client_credentials(client_id UUID PRIMARY KEY REFERENCES clients(id),email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE client_email_verifications(client_id UUID NOT NULL REFERENCES clients(id),email TEXT NOT NULL,verified_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE client_pilot_access(client_id UUID PRIMARY KEY REFERENCES clients(id),email TEXT NOT NULL,reason TEXT NOT NULL DEFAULT 'synthetic fixture',expires_at TIMESTAMPTZ NOT NULL DEFAULT now()+interval '1 hour',revoked_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE ai_provider_comparisons(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),client_id UUID NOT NULL REFERENCES clients(id),query TEXT NOT NULL,results JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
`);
const marker='Fixture comparison answer for this pilot only';
const otherMarker='Never show other tenant marker';
await db.query("INSERT INTO clients(id,name,domain,plan) VALUES ($1,'ZERA Clothing','own.example.test','Pilot'),($2,'Other Fixture Tenant','other.example.test','Pilot')",[own,other]);
await db.query("INSERT INTO client_credentials(client_id,email,password_hash) VALUES ($1,'own@example.test',$3),($2,'other@example.test',$3)",[own,other,hash]);
await db.query("INSERT INTO client_pilot_access(client_id,email) VALUES ($1,'own@example.test'),($2,'other@example.test')",[own,other]);
await db.query("INSERT INTO client_email_verifications(client_id,email) VALUES ($1,'own@example.test'),($2,'other@example.test')",[own,other]);
const cmp=answer=>JSON.stringify([{provider:'gemini',status:'answer-received-unverified',verified:false,answer}]);
await db.query("INSERT INTO ai_provider_comparisons(client_id,query,results) VALUES ($1,'Fixture neutral question',$3::jsonb),($2,'Unrelated private question',$4::jsonb)",[own,other,cmp(marker),cmp(otherMarker)]);
const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(httpPort)],{cwd:root,env:{
 PATH:process.env.PATH,HOME:'/tmp',NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',LANG:'C.UTF-8',
 NODE_OPTIONS:'--import='+fileURLToPath(new URL('./capture-provider.mjs',import.meta.url)),
 ...(mail?{RESEND_API_KEY:'isolated-fixture-no-real-key',RESEND_FROM_EMAIL:'reports@example.test',AV_CAPTURE:capture}:{}),
 AUTH_SECRET:randomBytes(48).toString('hex'),ADMIN_PASSWORD:'Fixture only; not production',
 DATABASE_URL:'postgresql://postgres:local-fixture@'+sql.getServerConn()+'/postgres?sslmode=disable',
 ZERA_CHANNEL_REPORT_CLIENT_ID:own,CUSTOMER_SETTLEMENT_PROOF_ENABLED:'true'
},stdio:['ignore','pipe','pipe']});
let logs='';for(const s of [child.stdout,child.stderr])s.on('data',d=>{logs+=d.toString()});
const http=(p,options={})=>fetch(origin+p,{...options,redirect:'manual',signal:AbortSignal.timeout(12000)});
const pdfpath='/api/client-portal/report';
const login=async(email,pass)=>{
 const res=await http('/api/client-auth/login',{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify({email,password:pass,language:'tr'})});
 if(res.status!==200)return {status:res.status,error:(await res.json()).error};
 const raw=res.headers.get('set-cookie');
 assert.match(raw,/HttpOnly/);assert.match(raw,/Secure/);assert.match(raw,/SameSite=Strict/);
 return {status:res.status,cookie:raw.split(';')[0]};
};
const readPDF=async response=>{
 assert.equal(response.status,200);
 assert.equal(response.headers.get('content-type'),'application/pdf');
 assert.match(response.headers.get('cache-control'),/private.*no-store/);
 const bytes=Buffer.from(await response.arrayBuffer());
 assert.equal(bytes.subarray(0,4).toString(),'%PDF');
 return execFileSync('pdftotext',['-layout','-','-'],{input:bytes,encoding:'utf8'});
};
try{
 let ready=false;
 for(let i=0;i<70;i++){try{if((await http('/musteri-giris')).status===200){ready=true;break}}catch{}await delay(300)}
 assert.equal(ready,true);
 assert.equal((await http('/musteri-panel')).status,307);
 assert.equal((await http(pdfpath)).status,401);
 assert.equal((await login('own@example.test','incorrect-fixture')).status,401);
 const main=await login('own@example.test',password);
 assert.equal(main.status,200,JSON.stringify(main));
 const heads={cookie:main.cookie,'accept-language':'tr-TR'};
 assert.equal((await http('/musteri-panel',{headers:heads})).status,200);
 const review=await http('/musteri-panel/rapor/zera',{headers:heads});
 assert.equal(review.status,200);
 assert.match(await review.text(),/Dijital kanal raporu/);
 const panel=await http('/api/client-portal',{headers:heads});assert.equal(panel.status,200);
 const account=(await panel.json()).account;
 assert.equal(account.access.kind,'pilot');
 assert.equal(account.reportEvidence.latestGemini.results[0].answer,marker);
 assert.equal(account.reportEvidence.latestGemini.results[0].verified,false);
 assert.equal(account.showZeraChannelReport,true);
 const response=await http(pdfpath+'?download=1&clientId='+other,{headers:heads});
 assert.match(response.headers.get('content-disposition'),/^attachment;/);
 const pdf=await readPDF(response);
 assert.ok(pdf.includes(marker));
 assert.match(pdf,/Dijital kanallar ve Gemini kaynak kontrolu/i);
 assert.ok(!pdf.includes(otherMarker));
 const foreign=await login('other@example.test',password);
 const theirHeaders={cookie:foreign.cookie};
 assert.equal((await http('/musteri-panel/rapor/zera',{headers:theirHeaders})).status,404);
 const theirPdf=await readPDF(await http(pdfpath,{headers:theirHeaders}));
 assert.ok(theirPdf.includes(otherMarker));
 assert.ok(!theirPdf.includes(marker));
 assert.doesNotMatch(theirPdf,/Dijital kanallar ve Gemini kaynak kontrolu/i);
 const emailRequest=()=>http(pdfpath+'/email',{method:'POST',headers:{...heads,origin,'content-type':'application/json'},body:JSON.stringify({confirmSendReport:true})});
 const delivery=await emailRequest();
 if(mail){
  assert.equal(delivery.status,200);
  const status=await delivery.json();
  assert.equal(status.status,'provider-accepted');
  assert.equal(status.duplicate,false);
  const repeated=await emailRequest();assert.equal(repeated.status,200);assert.equal((await repeated.json()).duplicate,true);
  const hits=readFileSync(capture,'utf8').trim().split('\n').map(line=>JSON.parse(line));
  assert.equal(hits.length,1);
  assert.deepEqual(hits[0].to,['own@example.test']);
  const attached=Buffer.from(hits[0].attachments[0].content,'base64');
  const deliveryPDF=execFileSync('pdftotext',['-layout','-','-'],{input:attached,encoding:'utf8'});
  assert.equal(deliveryPDF,pdf);
 }else{
  assert.equal(delivery.status,503);
  assert.match((await delivery.json()).error,/servisi hazır değil/);
 }
 await db.query('UPDATE client_pilot_access SET revoked_at=now() WHERE client_id=$1',[own]);
 assert.equal((await http(pdfpath,{headers:heads})).status,403);
 console.log('BUILT_HTTP_PASS login, panel, same answer PDF, private access, revocation; '+(mail?'simulated provider gave identical PDF and duplicate did not resend':'missing mail provider fail-closed')+'; no external email or payment');
}catch(e){console.error(logs);throw e}finally{child.kill();await sql.stop();await db.close();rmSync(scratch,{recursive:true,force:true})}
