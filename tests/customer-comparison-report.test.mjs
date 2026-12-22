import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {PDFDocument,decodePDFRawStream,PDFRawStream} from 'pdf-lib';
import {comparisonReportRows,readCustomerComparisonReport} from '../lib/customer-comparison-report.mjs';
import {buildReportResponse} from '../lib/report-pdf.js';
const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const result={provider:'gemini',status:'source-supported-answer',verified:true,answer:'AI yanıtı',evidence:{sourceUrl:'https://example.org/source',observation:'AI yanıtı'}};
const row={clientId:id,query:'Test sorgusu',results:[result],createdAt:'2026-10-31T12:00:00Z'};
test('report only accepts the authenticated customer and supported response types',()=>{
 const normalized=comparisonReportRows([row,{...row,clientId:other},{...row,results:[{provider:'gemini',status:'failed',answer:'error'}]}],id);
 assert.equal(normalized.length,1);assert.equal(normalized[0].results[0].supported,true);
 assert.equal(normalized[0].results[0].sourceUrl,'https://example.org/source');
 assert.deepEqual(comparisonReportRows([row],''),[]);
 assert.deepEqual(comparisonReportRows(normalized,id),normalized);
});
test('missing evidence, unsafe sources or unverified claims cannot become source-supported',()=>{
 for(const change of [{verified:false},{status:'answer-received-unverified'},{evidence:null},{evidence:{sourceUrl:'javascript:alert(1)',observation:'x'}},{evidence:{sourceUrl:'https://secret:password@example.org',observation:'x'}},{evidence:{sourceUrl:'https://example.org',observation:''}}]){
  const r=comparisonReportRows([{...row,results:[{...result,...change}]}],id)[0].results[0];
  assert.equal(r.supported,false);assert.equal(r.sourceUrl,null);assert.equal(r.observation,null);
 }
});
test('database reader uses customer-bound SELECT without provisioning a missing table',async()=>{
 const db=new PGlite();const calls=[];const pool={query:(sql,args)=>{calls.push(sql);return db.query(sql,args)}};
 try{
  assert.deepEqual(await readCustomerComparisonReport(pool,id),[]);
  assert.equal(calls.length,1);
  await db.exec('CREATE TABLE ai_provider_comparisons(client_id UUID,query TEXT,results JSONB,created_at TIMESTAMPTZ)');
  for(const client of [id,other])await db.query('INSERT INTO ai_provider_comparisons VALUES($1,$2,$3::jsonb,NOW())',[client,'fixture',JSON.stringify([result])]);
  const rows=await readCustomerComparisonReport(pool,id);assert.equal(rows.length,1);assert.equal(rows[0].clientId,id);
  assert.ok(calls.every(sql=>sql.startsWith('SELECT')));
 }finally{await db.close()}
});
test('historical verified flags cannot support a passage absent from the displayed answer',()=>{
 for(const answer of ['Different answer','x'.repeat(2000)+'AI yanıtı']){
  const normalized=comparisonReportRows([{...row,results:[{...result,answer}]}],id);
  assert.equal(normalized[0].results[0].supported,false);
  assert.equal(normalized[0].results[0].evidence,null);
  assert.equal(normalized[0].results[0].status,'answer-received-unverified');
 }
 assert.deepEqual(comparisonReportRows([{...row,results:[{...result,answer:''}]}],id),[]);
});
test('evidence-only pilot renders a valid PDF without requiring or inventing a scored scan',async()=>{
 const response=await buildReportResponse({clientId:id,clients:[{id,name:'ZERA TEST'}],allScans:[],comparisons:[null,row,{...row,clientId:other}],pilot:true});
 assert.equal(response.headers.get('content-type'),'application/pdf');
 const pdf=await PDFDocument.load(await response.arrayBuffer());assert.ok(pdf.getPageCount()>=1);
});

test('customer report includes only its complete zero-price OpenRouter observations',async()=>{
 const db=new PGlite();
 try{
  await db.exec('CREATE TABLE answer_evidence_runs(entity_type TEXT,entity_id UUID,result JSONB,created_at TIMESTAMPTZ)');
  const observation={provider:'OpenRouter',mode:'openrouter-free-api-no-search',model:'test/model:free',responseId:'fixture-id',
   usage:{cost:{total_cost:0}},truncated:false,brandPrompted:false,brandMentioned:false,query:'Neutral prompt',text:'Fixture response'};
  for(const [type,owner,text,extra] of [
   ['client',id,'Own response',{}],['client',other,'Another customer',{}],
   ['prospect',id,'Prospect response',{}],['client',id,'Incomplete response',{truncated:true}],
   ['client',id,'Paid response',{usage:{cost:{total_cost:1}}}],
   ['client',id,'Unidentified response',{responseId:''}]
  ])await db.query('INSERT INTO answer_evidence_runs VALUES($1,$2,$3::jsonb,NOW())',
   [type,owner,JSON.stringify({measurementPolicy:'verified-zero-price-only',automationKind:'pilot-first',measurementOrigin:'scheduler',observations:[{...observation,text,...extra}]})]);
  const rows=await readCustomerComparisonReport(db,id);
  assert.equal(rows.length,1);
  assert.equal(rows[0].results[0].answer,'Own response');
  assert.equal(rows[0].results[0].supported,false);
  assert.equal(rows[0].results[0].provider,'openrouter');
  assert.deepEqual(comparisonReportRows(rows,id),[]);
  const response=await buildReportResponse({clientId:id,clients:[{id,name:'ZERA TEST'}],allScans:[],comparisons:rows,pilot:true});
  const pdf=await PDFDocument.load(await response.arrayBuffer());
  const streams=pdf.context.enumerateIndirectObjects()
   .map(([,object])=>object).filter(object=>object instanceof PDFRawStream)
   .filter(stream=>String(stream.dict.get(pdf.context.obj('Subtype'))) !== '/Image')
   .map(stream=>Buffer.from(decodePDFRawStream(stream).decode()).toString('ascii')).join('\n');
  const encoded=text=>Buffer.from(text).toString('hex').toUpperCase();
  assert.ok(streams.includes(encoded('AI yaniti (alinti): Own response')));
  assert.ok(streams.includes(encoded('OpenRouter - Dogrulanmamis AI yaniti')));
  assert.ok(streams.includes(encoded('Otomatik pilot olcumu - ucretsiz OpenRouter API sorgusu.')));
  assert.ok(!streams.includes(encoded('AI yaniti (alinti): Another customer')));
 }finally{await db.close()}
});

test('invalid evidence rows do not consume the display limit',()=>{
 const invalid=Array.from({length:20},()=>({...row,results:[]}));
 const rows=comparisonReportRows([...invalid,{...row,clientId:other},row],id);
 assert.equal(rows.length,1);
 assert.equal(rows[0].query,row.query);
 assert.equal(comparisonReportRows(Array(21).fill(row),id).length,20);
});

test('PDF omits missing evidence dates and prints known dates',async()=>{
 const response=await buildReportResponse({clientId:id,clients:[{id,name:'Synthetic customer'}],allScans:[],
  comparisons:[{...row,query:'Missing date fixture',createdAt:null},{...row,query:'Known date fixture'}],pilot:true});
 const pdf=await PDFDocument.load(await response.arrayBuffer());
 const streams=pdf.context.enumerateIndirectObjects().map(([,object])=>object)
  .filter(object=>object instanceof PDFRawStream && String(object.dict.get(pdf.context.obj('Subtype'))) !== '/Image')
  .map(stream=>Buffer.from(decodePDFRawStream(stream).decode()).toString('ascii')).join('\n');
 const encoded=text=>Buffer.from(text).toString('hex').toUpperCase();
 const dateLabel=value=>'Kayit: '+new Date(value).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'});
 assert.ok(streams.includes(encoded('Sorgu: Missing date fixture')));
 assert.ok(streams.includes(encoded(dateLabel(row.createdAt))));
 assert.ok(!streams.includes(encoded(dateLabel(null))));
});

test('dated evidence from both sources takes priority at the report limit',async()=>{
 const clientId='synthetic-report';
 const legacy=(query,createdAt)=>({clientId,query,createdAt,results:[
  {provider:'gemini',status:'answer-received-unverified',answer:'Synthetic response'}
 ]});
 const legacyRows=[legacy('Unknown date',null),...Array.from({length:19},(_,i)=>
  legacy('Legacy '+i,'2026-12-01T00:00:00Z'))];
 const freeRows=[{clientId,createdAt:'2026-12-02T00:00:00Z',result:{
  measurementPolicy:'verified-zero-price-only',observations:[{
   provider:'OpenRouter',mode:'openrouter-free-api-no-search',model:'synthetic:free',
   responseId:'fixture',usage:{cost:{total_cost:0}},truncated:false,brandPrompted:false,
   query:'New free evidence',text:'Synthetic response'
  }]
 }}];
 const pool={async query(sql,params){
  if(!params)return {rows:[{name:'ai_provider_comparisons',free_evidence:'answer_evidence_runs'}]};
  assert.deepEqual(params,[clientId]);
  assert.match(sql,/ORDER BY created_at DESC NULLS LAST LIMIT 20/);
  return {rows:sql.includes('ai_provider_comparisons')?legacyRows:freeRows};
 }};
 const rows=await readCustomerComparisonReport(pool,clientId);
 assert.equal(rows.length,20);
 assert.equal(rows[0].query,'New free evidence');
 assert.ok(rows.every(row=>row.createdAt));
});
