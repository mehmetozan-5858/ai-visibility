import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {readLinkedPilotAssessment} from '../lib/linked-pilot-assessment.mjs';
import {freeAssessmentEvidence} from '../lib/free-assessment-rules.js';
import {buildApplicantAssessmentPdf} from '../lib/applicant-assessment-pdf.mjs';
import {PDFDocument} from 'pdf-lib';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const table=(file,name)=>{
 const ddl=read('lib/'+file+'.js').match(new RegExp('CREATE TABLE IF NOT EXISTS '+name+'\\s*\\([^`]+`'));
 assert.ok(ddl,'missing application schema for '+name);
 return ddl[0].slice(0,-1);
};

test('application UUID schemas and review migrations preserve one verified applicant-to-report link',async()=>{
 const db=new PGlite();
 const clientId=randomUUID(),leadId=randomUUID(),prospectId=randomUUID();
 const scope={clientId,leadId};
 try{
  for(const [file,name] of [['repository','clients'],['leads','customer_leads'],['prospects','prospects'],
   ['client-credentials','client_credentials'],['pilot-access','client_pilot_access'],['answer-evidence-store','answer_evidence_runs']]){
   await db.exec(table(file,name));
  }
  for(const migration of ['lead-email-challenges-review','applicant-assessment-links-review']){
   await db.exec(read('migrations/'+migration+'.sql'));
  }
  await db.query("INSERT INTO clients(id,name,domain) VALUES ($1,'Example','example.org')",[clientId]);
  await db.query("INSERT INTO customer_leads(id,name,business_name,website,email) VALUES ($1,'Sample','Example','https://example.org/','sample@example.invalid')",[leadId]);
  await db.query("INSERT INTO prospects(id,name,domain) VALUES ($1,'Example','example.org')",[prospectId]);
  await db.query("INSERT INTO client_credentials(client_id,email,password_hash) VALUES ($1,'sample@example.invalid','synthetic-disabled')",[clientId]);
  await db.query("INSERT INTO client_pilot_access(client_id,email,reason,expires_at) VALUES ($1,'sample@example.invalid','synthetic',NOW()+interval '1 day')",[clientId]);
  await db.query("INSERT INTO applicant_assessment_links(lead_id,prospect_id,review_id,verified_domain,verified_at) VALUES ($1,$2,$3,'example.org',NOW())",[leadId,prospectId,randomUUID()]);
  await db.query("INSERT INTO lead_email_challenges(lead_id,email,code_digest,expires_at,verified_at) VALUES ($1,'sample@example.invalid','synthetic',NOW()+interval '1 hour',NOW())",[leadId]);
  assert.equal(await readLinkedPilotAssessment(db,scope),null);
  await db.exec("UPDATE lead_email_challenges SET consumed_at=NOW()");
  const business=await readLinkedPilotAssessment(db,scope);
  assert.equal(business.id,prospectId);
  const observations=Array.from({length:6},(_,i)=>({brandPrompted:false,truncated:false,brandMentioned:i<3,
    provider:i<3?'one':'two',model:'test',mode:'test',query:'Question '+i%3,text:'Sample'}));
  for(const id of [prospectId,randomUUID()]){
   await db.query("INSERT INTO answer_evidence_runs(id,entity_type,entity_id,entity_name,domain,result) VALUES ($1,'prospect',$2,'Example','example.org',$3)",[randomUUID(),id,{observations}]);
  }
  const runs=await db.query('SELECT entity_id AS "entityId",entity_type AS "entityType",domain,created_at AS "createdAt",result FROM answer_evidence_runs');
  const assessment=freeAssessmentEvidence(business,runs.rows);
  assert.equal(assessment.samples,6);assert.equal(assessment.score,50);
  const pdf=await PDFDocument.load(await buildApplicantAssessmentPdf({business,assessment}));
  assert.ok(pdf.getPageCount()>0);
  assert.equal(await readLinkedPilotAssessment(db,{...scope,clientId:randomUUID()}),null);
  assert.equal(await readLinkedPilotAssessment(db,{...scope,leadId:randomUUID()}),null);
  await db.exec('UPDATE client_pilot_access SET expires_at=NOW()');
  assert.equal(await readLinkedPilotAssessment(db,scope),null);
  await db.exec("UPDATE client_pilot_access SET expires_at=NOW()+interval '1 day'; UPDATE applicant_assessment_links SET revoked_at=NOW()");
  assert.equal(await readLinkedPilotAssessment(db,scope),null);
 }finally{await db.close()}
});
