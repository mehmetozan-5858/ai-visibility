// Manual scope: exact existing draft PR, disposable anonymous Postgres only.
// Never use a configured production DSN, account API token, customer or provider.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID,randomBytes,scryptSync} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {PDFDocument,PDFRawStream,decodePDFRawStream} from 'pdf-lib';
import {databasePool} from '../lib/database-runtime.js';
import {prepareCustomerComparisonStorage} from '../lib/customer-comparison-schema.mjs';
import {readCustomerComparisonReport} from '../lib/customer-comparison-report.mjs';
const event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH||'/dev/null','utf8'));
if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_REPOSITORY!=='mehmetozan-5858/ai-visibility'||
 process.env.GITHUB_EVENT_NAME!=='pull_request'||event.number!==312||
 event.pull_request?.head?.repo?.full_name!==process.env.GITHUB_REPOSITORY||
 event.pull_request?.head?.ref!=='review/preserve-completed-scan-past-history-window')
 throw Error('Restricted to the approved draft acceptance scope');
const base='https://claimable.neon.tech';
const mask=s=>{if(s)console.log('::add-mask::'+String(s).replace(/\r|\n/g,''))};
let project='',token='',dsn='',pool,app;let stage='register';let checks=0;
const check=(condition,label)=>{assert(condition,label);checks++;console.log('PASS '+label)};
const call=async(path,options={})=>{
 const r=await fetch(base+path,{...options,redirect:'error',signal:AbortSignal.timeout(25000)});
 if(!r.ok)throw Error('claimable HTTP '+r.status);
 return r.json();
};
try{
 const reg=await call('/v1/agent/identity',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
  type:'anonymous',capabilities:['postgres'],source:'isolated-report-ci',region_id:'aws-eu-central-1'})});
 project=reg.project?.id;mask(reg.identity_assertion);mask(project);
 check(typeof project==='string'&&/^[a-z0-9-]+$/.test(project)&&reg.capabilities?.length===1&&
  reg.capabilities[0].capability==='postgres'&&reg.capabilities[0].granted===true&&
  Date.parse(reg.project.expires_at)>Date.now()&&Date.parse(reg.project.expires_at)-Date.now()<73*3600000,'temporary unclaimed PostgreSQL only');
 stage='exchange';
 const auth=await call('/v1/oauth2/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:reg.identity_assertion,resource:base+'/'})});
 token=auth.access_token;mask(token);check(Boolean(token),'scoped claimable token');
 const creds=await call('/v1/projects/'+project+'/credentials',{headers:{authorization:'Bearer '+token}});
 dsn=creds.database_url;mask(dsn);
 const url=new URL(dsn);mask(url.password);mask(decodeURIComponent(url.password));
 check(creds.project_id===project&&creds.branch_id===reg.project.branch_id&&!Object.keys(creds.services||{}).length&&
  url.protocol==='postgresql:'&&url.hostname.endsWith('.neon.tech')&&url.searchParams.get('sslmode')==='require','disposable DSN verified');
 stage='native connection';
 pool=databasePool(dsn);
 const info=(await pool.query("SELECT current_setting('server_version_num')::int AS version,(SELECT count(*)::int FROM information_schema.tables WHERE table_schema='public') AS tables")).rows[0];
 check(info.version>=180000&&info.version<190000&&info.tables===0,'native pg on empty real Neon PostgreSQL 18');
 stage='synthetic DDL';
 const ddl=(file,table)=>{const match=readFileSync(new URL('../lib/'+file+'.js',import.meta.url),'utf8').match(new RegExp('CREATE TABLE IF NOT EXISTS '+table+'\\s*\\([^\x60]+\x60'));
  assert(match,table);return pool.query(match[0].slice(0,-1))};
 await ddl('repository','clients');await ddl('repository','scans');await ddl('client-credentials','client_credentials');await ddl('pilot-access','client_pilot_access');await ddl('answer-evidence-store','answer_evidence_runs');
 const own=randomUUID(),other=randomUUID(),salt=randomBytes(16),password='Synthetic-'+randomBytes(18).toString('hex');
 mask(password);const hash='scrypt$'+salt.toString('hex')+'$'+scryptSync(password,salt,64).toString('hex');mask(hash);
 await pool.query("INSERT INTO clients(id,name,domain,plan) VALUES($1,'Synthetic Alpha','alpha.example.invalid','Pilot'),($2,'Synthetic Beta','beta.example.invalid','Pilot')",[own,other]);
 await pool.query("INSERT INTO client_credentials(client_id,email,password_hash) VALUES($1,'alpha@example.invalid',$3),($2,'beta@example.invalid',$3)",[own,other,hash]);
 await pool.query("INSERT INTO client_pilot_access(client_id,email,reason,expires_at) VALUES($1,'alpha@example.invalid','isolated CI',NOW()+interval '1 hour'),($2,'beta@example.invalid','isolated CI',NOW()+interval '1 hour')",[own,other]);
 await prepareCustomerComparisonStorage(pool,own);
 const source='https://example.org/proof',answer='Synthetic public evidence',foreign='Other tenant marker';
 const cmp=answer=>JSON.stringify([{provider:'openai',status:'source-supported-answer',verified:true,answer,evidence:{sourceUrl:source,observation:answer}}]);
 await pool.query("INSERT INTO ai_provider_comparisons(id,client_id,query,results) VALUES($1,$2,'Recovered', $3),($4,$5,'Foreign', $6)",[randomUUID(),own,cmp(answer),randomUUID(),other,cmp(foreign)]);
 await pool.query("INSERT INTO ai_provider_comparisons(id,client_id,query,results,created_at) SELECT gen_random_uuid(),$1,'Invalid '||n,'[]',NOW()+n*interval '1 minute' FROM generate_series(1,40) n",[own]);
 const obs={provider:'OpenRouter',mode:'openrouter-free-api-no-search',model:'synthetic/test:free',responseId:'repeat',usage:{cost:{total_cost:0}},truncated:false,brandPrompted:false,query:'Synthetic',text:'Newest repeat'};
 const wrap=observations=>JSON.stringify({measurementPolicy:'verified-zero-price-only',observations});
 await pool.query("INSERT INTO answer_evidence_runs(id,entity_type,entity_id,entity_name,domain,result,created_at) SELECT gen_random_uuid(),'client',$1,'Synthetic Alpha','alpha.example.invalid',$2::jsonb,NOW()-n*interval '1 minute' FROM generate_series(1,40)n",[own,wrap([obs])]);
 await pool.query("INSERT INTO answer_evidence_runs(id,entity_type,entity_id,entity_name,domain,result,created_at) VALUES(gen_random_uuid(),'client',$1,'Synthetic Alpha','alpha.example.invalid',$2::jsonb,NOW()-interval '1 day')",[own,wrap([{...obs,responseId:'second',text:'Recovered free answer'}])]);
 const rows=await readCustomerComparisonReport(pool,own);
 check(rows.length===3&&rows.some(r=>r.results[0].answer===answer)&&rows.some(r=>r.results[0].answer==='Recovered free answer'),'native history beyond invalid and replayed rows');
 check(rows.every(r=>r.clientId===own)&&!JSON.stringify(rows).includes(foreign),'native tenant isolation');
 await pool.query("INSERT INTO scans(id,client_id,status,score,completed_at,created_at) VALUES($1,$2,'completed',0,NOW()-interval '2 days',NOW()-interval '2 days'),($3,$4,'completed',91,NOW(),NOW())",[randomUUID(),own,randomUUID(),other]);
 await pool.query("INSERT INTO scans(id,client_id,status,created_at) SELECT gen_random_uuid(),$1,'pending',NOW()-n*interval '1 minute' FROM generate_series(1,30)n",[own]);
 stage='built app HTTP';
 const listener=createServer();await new Promise((ok,fail)=>listener.once('error',fail).listen(0,'127.0.0.1',ok));const port=listener.address().port;await new Promise(ok=>listener.close(ok));
 const origin='http://127.0.0.1:'+port;
 const authSecret=randomBytes(48).toString('hex');mask(authSecret);
 app=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{
  env:{PATH:process.env.PATH,HOME:'/tmp',NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',
  DATABASE_URL:dsn,AUTH_SECRET:authSecret,ADMIN_PASSWORD:'Synthetic-only',CUSTOMER_SETTLEMENT_PROOF_ENABLED:'true'},stdio:'ignore'});
 const http=(p,o={})=>fetch(origin+p,{...o,redirect:'manual',signal:AbortSignal.timeout(30000)});
 let ready=false;for(let i=0;i<50;i++){try{if((await http('/musteri-giris')).status===200){ready=true;break}}catch{}await delay(300)}
 check(ready,'built application started');
 check((await http('/api/client-portal/report')).status===401,'anonymous report denied');
 const login=async(email,pass)=>http('/api/client-auth/login',{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify({email,password:pass,language:'tr'})});
 check((await login('alpha@example.invalid','wrong')).status===401,'wrong password denied');
 const a=await login('alpha@example.invalid',password);check(a.status===200,'correct login over actual native Neon');
 const cookie=a.headers.get('set-cookie').split(';')[0];mask(cookie);
 const heads={cookie,'accept-language':'tr-TR'};
 const p=await http('/api/client-portal',{headers:heads});check(p.status===200,'native panel HTTP');
 const account=(await p.json()).account;check(account.access.kind==='pilot'&&account.reportEvidence.comparisonCount===3&&account.reportEvidence.latest.results[0].answer===answer,'panel recovers latest valid comparison');
 check(account.scans.some(s=>s.status==='completed'&&s.score===0)&&account.scans.filter(s=>s.status==='pending').length===30,'panel preserves measured zero score');
 const q=await http('/api/client-portal/report?download=1',{headers:heads});check(q.status===200&&q.headers.get('content-type')==='application/pdf'&&q.headers.get('cache-control').includes('no-store'),'private PDF native HTTP');
 const doc=await PDFDocument.load(await q.arrayBuffer());const streams=doc.context.enumerateIndirectObjects().map(([,o])=>o).filter(o=>o instanceof PDFRawStream&&String(o.dict.get(doc.context.obj('Subtype')))!=='/Image').map(o=>Buffer.from(decodePDFRawStream(o).decode()).toString('ascii')).join('\n');
 const hex=s=>Buffer.from(s).toString('hex').toUpperCase();
 check(streams.includes(hex(answer))&&streams.includes(hex(source))&&streams.includes(hex('Kayitli tarama skoru: 0/100'))&&!streams.includes(hex(foreign)),'native PDF matches source, answer, score and tenant');
 await pool.query('UPDATE client_pilot_access SET revoked_at=NOW() WHERE client_id=$1',[own]);
 check((await http('/api/client-portal/report',{headers:heads})).status===403,'revoked access denied');
 console.log('CHECKS '+checks+'; native PostgreSQL, built application HTTP, synthetic only');
}catch(e){console.error('FAILED stage '+stage+'; '+(e.code||e.name));process.exitCode=1}
finally{
 if(app)app.kill();
 if(pool)await pool.end().catch(()=>{});
 if(project&&token){try{const r=await fetch(base+'/v1/projects/'+project,{method:'DELETE',headers:{authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)});
 console.log(r.ok?'Disposable project removed':'Disposable project expires automatically');}catch{console.log('Disposable project expires automatically')}}
}
