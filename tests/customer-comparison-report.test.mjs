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
  await db.exec('CREATE TABLE ai_provider_comparisons(client_id UUID,query TEXT,results JSONB,created_at TIMESTAMPTZ,id UUID PRIMARY KEY DEFAULT gen_random_uuid())');
  for(const client of [id,other])await db.query('INSERT INTO ai_provider_comparisons(client_id,query,results,created_at) VALUES($1,$2,$3::jsonb,NOW())',[client,'fixture',JSON.stringify([result])]);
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
  await db.exec('CREATE TABLE answer_evidence_runs(entity_type TEXT,entity_id UUID,result JSONB,created_at TIMESTAMPTZ,id UUID PRIMARY KEY DEFAULT gen_random_uuid())');
  const observation={provider:'OpenRouter',mode:'openrouter-free-api-no-search',model:'test/model:free',responseId:'fixture-id',
   usage:{cost:{total_cost:0}},truncated:false,brandPrompted:false,brandMentioned:false,query:'Neutral prompt',text:'Fixture response'};
  for(const [type,owner,text,extra] of [
   ['client',id,'Own response',{}],['client',other,'Another customer',{}],
   ['prospect',id,'Prospect response',{}],['client',id,'Incomplete response',{truncated:true}],
   ['client',id,'Paid response',{usage:{cost:{total_cost:1}}}],
   ['client',id,'Unidentified response',{responseId:''}]
  ])await db.query('INSERT INTO answer_evidence_runs(entity_type,entity_id,result,created_at) VALUES($1,$2,$3::jsonb,NOW())',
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
   provider:'OpenRouter',mode:'openrouter-free-api-no-search',model:'synthetic/model:free',
   responseId:'fixture',usage:{cost:{total_cost:0}},truncated:false,brandPrompted:false,
   query:'New free evidence',text:'Synthetic response'
  }]
 }}];
 const pool={async query(sql,params){
  if(!params)return {rows:[{name:'ai_provider_comparisons',free_evidence:'answer_evidence_runs'}]};
  assert.deepEqual(params,[clientId]);
  assert.match(sql,/ORDER BY created_at DESC NULLS LAST,id DESC LIMIT 201/);
  return {rows:sql.includes('ai_provider_comparisons')?legacyRows:freeRows};
 }};
 const rows=await readCustomerComparisonReport(pool,clientId);
 assert.equal(rows.length,20);
 assert.equal(rows[0].query,'New free evidence');
 assert.ok(rows.every(row=>row.createdAt));
});

test('a repeated response or unnamed model cannot replace a second valid free answer',async()=>{
 const observation={provider:'OpenRouter',mode:'openrouter-free-api-no-search',model:'example/model:free',
  responseId:'first',usage:{cost:{total_cost:0}},truncated:false,brandPrompted:false,query:'Synthetic search',text:'First answer'};
 const result={measurementPolicy:'verified-zero-price-only',observations:[
  {...observation,model:':free'}, {...observation,model:'example/paid'}, observation,
  {...observation,responseId:' first ',text:'Duplicate'}, {...observation,responseId:'second',text:'Second answer'}
 ]};
 const pool={async query(sql,params){
  if(!params)return {rows:[{free_evidence:'answer_evidence_runs'}]};
  assert.deepEqual(params,[id]);
  return {rows:[{clientId:other,result},{clientId:id,result}]};
 }};
 const rows=await readCustomerComparisonReport(pool,id);
 assert.deepEqual(rows.map(row=>row.results[0].answer),['First answer','Second answer']);
 assert.ok(rows.every(row=>row.clientId===id&&row.results[0].status==='answer-received-unverified'));
});

test('a replayed response across runs cannot hide another valid answer at the report limit',async()=>{
 const observation={provider:'OpenRouter',mode:'openrouter-free-api-no-search',model:'example/model:free',
  usage:{cost:{total_cost:0}},truncated:false,brandPrompted:false,query:'Synthetic search'};
 const run=(date,entries)=>({clientId:id,createdAt:date,result:{measurementPolicy:'verified-zero-price-only',
  observations:entries.map(([responseId,text])=>({...observation,responseId,text}))}});
 const pool={async query(sql,params){
  if(!params)return {rows:[{free_evidence:'answer_evidence_runs'}]};
  return {rows:[run('2026-12-29T00:00:00Z',[['a','Newest']]),
   run('2026-12-28T00:00:00Z',[[' a ','Replay'],['b','Second'],['c','Third']])]};
 }};
 const rows=await readCustomerComparisonReport(pool,id);
 assert.deepEqual(rows.map(r=>r.results[0].answer),['Newest','Second','Third']);
});

test('database history looks beyond the twenty newest invalid or replayed rows',async()=>{
 const db=new PGlite();
 const observation={provider:'OpenRouter',mode:'openrouter-free-api-no-search',model:'test/model:free',
  responseId:'repeat',usage:{cost:{total_cost:0}},truncated:false,brandPrompted:false,query:'Free query',text:'Newest copy'};
 const wrap=observations=>JSON.stringify({measurementPolicy:'verified-zero-price-only',observations});
 try{
  await db.exec(`CREATE TABLE ai_provider_comparisons(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),client_id UUID,query TEXT,results JSONB,created_at TIMESTAMPTZ);
    CREATE TABLE answer_evidence_runs(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),entity_type TEXT,entity_id UUID,result JSONB,created_at TIMESTAMPTZ)`);
  await db.query("INSERT INTO ai_provider_comparisons(client_id,query,results,created_at) SELECT $1,'Invalid '||n,'[]',NOW()+n*interval '1 minute' FROM generate_series(1,40) n",[id]);
  await db.query("INSERT INTO ai_provider_comparisons(client_id,query,results,created_at) VALUES($1,'Recovered evidence',$2::jsonb,NOW()),($3,'Foreign evidence',$2::jsonb,NOW()+interval '2 days')",[id,JSON.stringify([result]),other]);
  await db.query("INSERT INTO answer_evidence_runs(entity_type,entity_id,result,created_at) SELECT 'client',$1,$2::jsonb,NOW()+n*interval '1 minute' FROM generate_series(1,40) n",[id,wrap([observation])]);
  // A valid second answer exists behind forty replays.
  await db.query("INSERT INTO answer_evidence_runs(entity_type,entity_id,result,created_at) VALUES('client',$1,$2::jsonb,NOW()),('client',$3,$4::jsonb,NOW()+interval '2 days')",
   [id,wrap([{...observation,responseId:'new',text:'Recovered free answer'}]),other,wrap([{...observation,responseId:'foreign',text:'Foreign answer'}])]);
  const rows=await readCustomerComparisonReport(db,id);
  assert.equal(rows.length,3);
  assert.ok(rows.some(r=>r.query==='Recovered evidence'));
  assert.deepEqual(rows.filter(r=>r.results[0].provider==='openrouter').map(r=>r.results[0].answer),['Newest copy','Recovered free answer']);
  assert.ok(rows.every(r=>r.clientId===id));
  assert.ok(!JSON.stringify(rows).includes('Foreign'));
 }finally{await db.close()}
});

test('saturated history is not silently presented as empty, but complete newest twenty remain available',async()=>{
 const db=new PGlite();
 try{
  await db.exec('CREATE TABLE ai_provider_comparisons(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),client_id UUID,query TEXT,results JSONB,created_at TIMESTAMPTZ)');
  await db.query("INSERT INTO ai_provider_comparisons(client_id,query,results,created_at) SELECT $1,'Invalid '||n,'[]',NOW()+n*interval '1 minute' FROM generate_series(1,200) n",[id]);
  await db.query("INSERT INTO ai_provider_comparisons(client_id,query,results,created_at) VALUES($1,'Older valid',$2::jsonb,NOW())",[id,JSON.stringify([result])]);
  await assert.rejects(readCustomerComparisonReport(db,id),/exceeds verification window/);
  await db.query("INSERT INTO ai_provider_comparisons(id,client_id,query,results,created_at) SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,$1,'Newest valid '||n,$2::jsonb,NOW()+interval '1 day' FROM generate_series(1,21) n",[id,JSON.stringify([result])]);
  const rows=await readCustomerComparisonReport(db,id);
  assert.equal(rows.length,20);
  assert.deepEqual(rows.map(r=>r.query),Array.from({length:20},(_,i)=>'Newest valid '+(21-i)));
 }finally{await db.close()}
});
