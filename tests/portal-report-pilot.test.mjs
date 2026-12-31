import {readLinkedPilotAssessment} from '../lib/linked-pilot-assessment.mjs';
import {buildApplicantAssessmentPdf} from '../lib/applicant-assessment-pdf.mjs';
import {freeAssessmentEvidence} from '../lib/free-assessment-rules.js';
import {createClientToken,verifyClientToken} from '../lib/admin-auth.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {PDFDocument, PDFRawStream,decodePDFRawStream} from 'pdf-lib';
import {buildReportResponse} from '../lib/report-pdf.js';
import {readCustomerComparisonReport} from '../lib/customer-comparison-report.mjs';
import {measuredScans} from '../lib/dashboard-snapshot.js';
import {resolveRequestLanguage} from '../lib/localized-ai.js';
import {zeraAppendixForCustomerReport} from '../lib/zera-channel-report.mjs';
import {orderGuideAllowed} from '../lib/order-guide-access.mjs';
import {hasVerifiedCustomerInstagram} from '../lib/customer-social-ownership.mjs';
import {SERVICE_CODES,servicePrice,formatMoney} from '../lib/regional-pricing.js';

// Run the real handlers with an isolated database and an injected synthetic session.
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
function loadHandler(path,dependencies){
 const source=read(path).replace(/^import .*$/gm,'').replace(/^export /gm,'');
 return new Function(...Object.keys(dependencies),source+'\nreturn GET;')(...Object.values(dependencies));
}
test('pilot panel and report use the same customer, score and answer; session, expiry and mismatched paid records fail closed',async()=>{
 const db=new PGlite();
 const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
 const previousSecret=process.env.AUTH_SECRET;
 try{
  await db.exec(`
   CREATE TABLE clients(id text,name text,domain text,plan text,competitors jsonb,status text,created_at timestamptz);
   CREATE TABLE scans(id text,client_id text,status text,score integer,results jsonb,created_at timestamptz,completed_at timestamptz);
   CREATE TABLE client_activity(id text,client_id text,event_type text,title text,detail text,metadata jsonb,created_at timestamptz);
   CREATE TABLE work_items(id text,client_id text,title text,category text,status text,detail text,source text,created_at timestamptz,updated_at timestamptz);
   CREATE TABLE payments(id text,client_id text,reference_code text,method text,status text,plan text,currency text,setup_amount integer,monthly_amount integer,service_start_consent_at timestamptz,terms_version text,created_at timestamptz,reported_at timestamptz,paid_at timestamptz);
   CREATE TABLE client_pilot_access(client_id text,email text,expires_at timestamptz,revoked_at timestamptz);
   CREATE TABLE ai_provider_comparisons(client_id text,query text,results jsonb,created_at timestamptz,id UUID PRIMARY KEY DEFAULT gen_random_uuid());
   INSERT INTO clients(id,name,plan,status) VALUES ('${id}','ZERA Clothing','Pilot','active'),('${other}','Other','Pilot','active');
   INSERT INTO client_pilot_access VALUES ('${id}','pilot@example.invalid',NOW()+interval '1 day',null);
   INSERT INTO scans VALUES ('own','${id}','completed',42,'[]',NOW()-interval '2 days',NOW()-interval '2 days'),
    ('older','${id}','completed',17,'[]',NOW()-interval '3 days',NOW()-interval '3 days'),
    ('foreign','${other}','completed',89,'[]',NOW(),NOW());
   INSERT INTO scans SELECT 'pending-'||n,'${id}','pending',null,'[]',NOW()-n*interval '1 minute',null FROM generate_series(1,30) n;
   INSERT INTO ai_provider_comparisons(client_id,query,results,created_at) VALUES
    ('${id}','Synthetic question','[{"provider":"gemini","status":"answer-received-unverified","answer":"Pilot fixture"}]',NOW()),
    ('${other}','Foreign question','[{"provider":"gemini","status":"answer-received-unverified","answer":"Unrelated fixture"}]',NOW()-interval '1 day');
  `);
  const repository=read('lib/repository.js').match(/export (async function getClientAccount[\s\S]*?\n})/)[1];
  const getClientAccount=new Function('withDb',repository+'\nreturn getClientAccount;')(work=>work(db));
  const databasePool=()=>db,getDatabaseUrl=()=>'isolated';
  const settlementSource=read('lib/customer-settlement-proof.mjs').replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const customerHasVerifiedSettlement=new Function('databasePool','getDatabaseUrl',settlementSource+'\nreturn customerHasVerifiedSettlement;')(databasePool,getDatabaseUrl);
  const accessSource=read('lib/pilot-access.js').replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const access=new Function('databasePool','getDatabaseUrl','initializeSchema','process','customerHasVerifiedSettlement',accessSource+'\nreturn {customerAccess,getPilotAccess};')(
   databasePool,getDatabaseUrl,async()=>{}, {env:{CUSTOMER_SETTLEMENT_PROOF_ENABLED:'true'}},customerHasVerifiedSettlement);
  let session=null,enabled=true;
  process.env.AUTH_SECRET=crypto.randomUUID()+crypto.randomUUID();
  const tokens=new Map();
  for(const clientId of [id,other])tokens.set(clientId,await createClientToken(clientId));
  const deps={...access,readLinkedPilotAssessment,linkedApplicantAssessmentEnabled:()=>enabled,
   checkRateLimit:()=>null,verifyApplicantAssessmentGrant:()=>null,buildApplicantAssessmentPdf,freeAssessmentEvidence,getClientAccount,databasePool,getDatabaseUrl,readCustomerComparisonReport,measuredScans,buildReportResponse,
   resolveRequestLanguage,orderGuideAllowed,hasVerifiedCustomerInstagram,servicePrice,formatMoney,SERVICE_CODES,zeraAppendixForCustomerReport,
   process:{env:{CUSTOMER_ASSESSMENT_PILOT_CLIENT_ID:other,CUSTOMER_ASSESSMENT_PILOT_LEAD_ID:'synthetic-lead'}},cookies:async()=>({get:()=>({value:tokens.get(session?.clientId)})}),verifyClientToken,getClientProfile:async()=>null};
  const panel=loadHandler('app/api/client-portal/route.js',deps),pdf=loadHandler('app/api/client-portal/report/route.js',deps);
  const req=new Request('https://example.invalid/?download=1');
  for(const handler of [panel,pdf])assert.equal((await handler(req)).status,401);
  session={clientId:id};
  const response=await panel(req);
  assert.equal(response.status,200);
  const {account}=await response.json();
  assert.equal(account.access.kind,'pilot');
  assert.equal(account.scans.length,31);
  assert.deepEqual(measuredScans(account.scans).map(scan=>[scan.id,scan.score]),[['own',42]]);
  assert.equal(account.reportEvidence.latestGemini.results[0].answer,'Pilot fixture');
  const report=await pdf(req);
  assert.equal(report.status,200);
  assert.match(report.headers.get('cache-control'),/private, no-store/);
  assert.match(report.headers.get('content-disposition'),/attachment/);
  const doc=await PDFDocument.load(await report.arrayBuffer());
  const text=doc.context.enumerateIndirectObjects().map(([,o])=>o).filter(o=>o instanceof PDFRawStream&&String(o.dict.get(doc.context.obj('Subtype')))!=='/Image')
   .map(o=>Buffer.from(decodePDFRawStream(o).decode()).toString('ascii')).join('\n');
  const hex=s=>Buffer.from(s).toString('hex').toUpperCase();
  assert.ok(text.includes(hex('Kayitli tarama skoru: '+measuredScans(account.scans)[0].score+'/100')));
  assert.ok(text.includes(hex('AI yaniti (alinti): '+account.reportEvidence.latestGemini.results[0].answer)));
  assert.ok(!text.includes(hex('Kayitli tarama skoru: 17/100')));
  assert.ok(!text.includes(hex('Unrelated fixture'))&&!text.includes(hex('Kayitli tarama skoru: 89/100')));
  // An independent synthetic business uses the same authenticated handlers.
  await db.exec(`
   INSERT INTO client_pilot_access VALUES ('${other}','second@example.invalid',NOW()+interval '1 day',null);
   INSERT INTO ai_provider_comparisons(client_id,query,results,created_at) VALUES
    ('${other}','Verified question','[{"provider":"openai","status":"source-supported-answer","verified":true,"answer":"Public finding","evidence":{"sourceUrl":"https://example.org/proof","observation":"Public finding"}}]',NOW());
  `);
  session={clientId:other};
  const second=await (await panel(req)).json();
  assert.equal(second.account.showPilotAssessment,false,'Unlinked application must not advertise a PDF');
  const assessment=loadHandler('app/api/applicant-assessment/route.js',deps);
  const assessReq=new Request('https://example.invalid/?source=customer-portal&format=pdf');
  await db.exec(`
   CREATE TABLE customer_leads(id text,website text,email text);
   CREATE TABLE client_credentials(client_id text,email text);
   CREATE TABLE prospects(id text,name text,domain text,country text,city text,sector text);
   CREATE TABLE applicant_assessment_links(lead_id text,prospect_id text,verified_at timestamptz,revoked_at timestamptz,verified_domain text);
   CREATE TABLE lead_email_challenges(lead_id text,email text,verified_at timestamptz,consumed_at timestamptz);
   CREATE TABLE answer_evidence_runs(entity_id text,entity_type text,domain text,created_at timestamptz,result jsonb,id UUID PRIMARY KEY DEFAULT gen_random_uuid());
   INSERT INTO customer_leads VALUES ('synthetic-lead','https://example.org','second@example.invalid');
   INSERT INTO client_credentials VALUES ('${other}','second@example.invalid');
   INSERT INTO prospects VALUES ('synthetic-prospect','Synthetic business','example.org','Türkiye','Sivas','Technology');
   INSERT INTO applicant_assessment_links VALUES ('synthetic-lead','synthetic-prospect',NOW(),null,'example.org');
   INSERT INTO lead_email_challenges VALUES ('synthetic-lead','second@example.invalid',NOW(),null);
  `);
  const checkGate=async(expected,status)=>{
   assert.equal((await (await panel(req)).json()).account.showPilotAssessment,expected);
   const response=await assessment(assessReq);
   assert.equal(response.status,status);
   assert.match(response.headers.get('cache-control'),/private, no-store/);
   if(expected){
    const pdf=await PDFDocument.load(await response.arrayBuffer());
    assert.ok(pdf.getPageCount()>0);
    assert.equal(response.headers.get('content-type'),'application/pdf');
   }
  };
  await checkGate(false,403);
  await db.exec('UPDATE lead_email_challenges SET consumed_at=NOW()');
  await checkGate(true,200);
  enabled=false;await checkGate(false,503);enabled=true;
  session={clientId:id};await checkGate(false,403);session={clientId:other};
  await db.exec("UPDATE applicant_assessment_links SET verified_domain='other.example'");
  await checkGate(false,403);
  await db.exec("UPDATE applicant_assessment_links SET verified_domain='example.org', revoked_at=NOW()");
  await checkGate(false,403);
  await db.exec('UPDATE applicant_assessment_links SET revoked_at=null; INSERT INTO applicant_assessment_links SELECT * FROM applicant_assessment_links');
  await checkGate(false,403);
  const latest=second.account.reportEvidence.latest;
  assert.equal(latest.query,'Verified question');
  assert.equal(latest.results[0].sourceUrl,'https://example.org/proof');
  assert.equal(latest.results[0].observation,'Public finding');
  assert.equal(latest.results[0].verified,true);
  assert.equal(latest.results[0].provider,'openai');
  assert.ok(!JSON.stringify(latest).includes('Pilot fixture'));
  assert.equal(second.account.reportEvidence.latestGemini,undefined);
  const secondPdf=await PDFDocument.load(await (await pdf(req)).arrayBuffer());
  const content=secondPdf.context.enumerateIndirectObjects().map(([,o])=>o)
   .filter(o=>o instanceof PDFRawStream&&String(o.dict.get(secondPdf.context.obj('Subtype')))!=='/Image')
   .map(o=>Buffer.from(decodePDFRawStream(o).decode()).toString('ascii')).join('\n');
  assert.ok(content.includes(hex('AI yaniti (alinti): '+latest.results[0].answer)));
  assert.ok(content.includes(hex('Kaynak: '+latest.results[0].sourceUrl)));
  assert.ok(content.includes(hex('Kayit: '+new Date(latest.createdAt).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'}))));
  assert.ok(!content.includes(hex('Pilot fixture')));
  assert.ok(content.includes(hex('Desteklenen bolum: '+latest.results[0].observation)));
  assert.equal(account.reportEvidence.latest.results[0].verified,false);
  assert.equal(account.reportEvidence.latest.results[0].sourceUrl,null);
  assert.equal(account.reportEvidence.latest.results[0].observation,null);
  assert.equal(account.reportEvidence.latest.results[0].answer,'Pilot fixture');
  assert.equal((await panel(req)).headers.get('cache-control'),'private, no-store, max-age=0');
  session={clientId:id};
  await db.exec(`
   UPDATE client_pilot_access SET expires_at=NOW();
   CREATE TABLE verified_customer_settlements(client_id text,payment_id text,paddle_event_id text,transaction_id text);
   CREATE TABLE paddle_live_events(event_id text,entity_id text,client_id text,payment_id text,event_type text);
   INSERT INTO payments(id,client_id,method,status) VALUES ('paid-test','${id}','paddle','paid');
   INSERT INTO verified_customer_settlements VALUES ('${id}','paid-test','test-event','txn_fixture');
   INSERT INTO paddle_live_events VALUES ('test-event','txn_fixture','${other}','paid-test','transaction.completed');
  `);
  for(const handler of [panel,pdf])assert.equal((await handler(req)).status,403);
  // A paid label and mismatched customer must not unlock either route.
  await db.exec("UPDATE paddle_live_events SET client_id='"+id+"'");
  assert.equal((await (await panel(req)).json()).account.access.kind,'paid');
  assert.equal((await pdf(req)).status,200);
  await db.exec("UPDATE payments SET status='refunded'");
  for(const handler of [panel,pdf])assert.equal((await handler(req)).status,403);
 }finally{
  if(previousSecret===undefined)delete process.env.AUTH_SECRET;else process.env.AUTH_SECRET=previousSecret;
  await db.close();
 }
});
