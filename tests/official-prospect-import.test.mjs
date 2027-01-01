import test from 'node:test';
import assert from 'node:assert/strict';
import {officialProspectBatch,verifyOfficialProspect,createOfficialProspectImportHandler,persistOfficialProspect} from '../lib/official-prospect-import.mjs';

const sample={name:'Example Precision Engineering',domain:'example.test',country:'United Kingdom',city:'London',sector:'Engineering consulting',sourceUrl:'https://www.example.test/about',excerpt:'We design industrial machinery for manufacturing customers.'};
const html=(body)=>'<!doctype html><html><head><title>Business</title></head><body>'+body+'</body></html>';
const page={url:'https://www.example.test/about',html:html('<h1>Example Precision Engineering</h1><p>'+sample.excerpt+'</p>')};
const now=()=>new Date('2027-01-01T18:50:00Z');
const verify=x=>verifyOfficialProspect(x,{read:async()=>page,now});
const batch=(...candidates)=>({candidates});
const request=(body,origin='https://app.example.test')=>new Request('https://app.example.test/api/prospects/official-source-import',{method:'POST',headers:{...(origin?{origin}:{}),'content-type':'application/json'},body:JSON.stringify(body)});
function handler(overrides={}){
 const events={reads:0,saved:[]};
 const POST=createOfficialProspectImportHandler({
  requireAdmin:async()=>null,enforceSameOrigin:req=>req.headers.get('origin')==='https://app.example.test'?null:Response.json({}, {status:403}),
  checkRateLimit:()=>null,databaseReady:()=>true,
  verify:async x=>{events.reads++;return verify(x)},
  save:async x=>{events.saved.push(x);return {status:'saved'}},...overrides
 });
 return {POST,events};
}
test('verified page is a timestamped candidate, not measured or registry-verified',async()=>{
 const candidate=officialProspectBatch(batch(sample))[0];
 const verified=await verify(candidate);
 assert.equal(verified.sourceReview.checkedAt,'2027-01-01T18:50:00.000Z');
 assert.equal(verified.sourceReview.method,'manual-source-review-v1');
 assert.deepEqual(verified.sourceReview.facts,[{sourceUrl:page.url,excerpt:sample.excerpt}]);
 assert.match(verified.sourceReview.scope,/AI görünürlüğü/);
 for(const forbidden of ['score','contactEmail','payment','provider','status'])assert.equal(verified[forbidden],undefined);
});
test('strict body rejects unsupported fields, false score/contact, huge/duplicate batches',()=>{
 for(const bad of [batch(),batch(...Array(6).fill(sample)),batch({...sample,score:100}),batch({...sample,contactEmail:'test@example.test'}),batch(sample,{...sample,name:'Another'}),batch(sample,{...sample,domain:'another.test',sourceUrl:'https://another.test/about'})])assert.throws(()=>officialProspectBatch(bad));
});
test('rejects insecure, off-domain, credentialed, queried and ported URLs before any fetch',()=>{
 for(const url of ['http://example.test/about','https://example.test.evil.test/a','https://sub.example.test/a','https://x@example.test/a','https://example.test:8443/a','https://example.test/a?token=x','https://example.test/a#p'])assert.throws(()=>officialProspectBatch(batch({...sample,sourceUrl:url})));
 for(const domain of ['localhost','127.0.0.1','https://example.test','example.test/path','[::1]'])assert.throws(()=>officialProspectBatch(batch({...sample,domain})));
});
test('literal excerpt and whole business name must be visible in the same HTML response',async()=>{
 for(const body of [
  html('<h1>Different company</h1><p>'+sample.excerpt+'</p>'),
  html('<h1>FakeExample Precision EngineeringX</h1><p>'+sample.excerpt+'</p>'),
  html('<h1>'+sample.name+'</h1><script>'+sample.excerpt+'</script>'),
  html('<h1>'+sample.name+'</h1><!-- '+sample.excerpt+' -->'),
  html('<h1>'+sample.name+'</h1><p>Different description</p>'),
  html('<h1>'+sample.name+'</h1><p>'+sample.excerpt+'</p>Verify you are human'),
 ])await assert.rejects(verifyOfficialProspect(sample,{read:async()=>({...page,html:body}),now}));
});
test('redirect final host must still be exact official host',async()=>{
 await assert.rejects(verifyOfficialProspect(sample,{read:async()=>({...page,url:'https://other.test/about'}),now}));
 await assert.rejects(verifyOfficialProspect(sample,{read:async()=>{throw Error('network timeout')},now}));
});
test('real HTTP handler verifies before save and returns no-store, no AI/email/paid actions',async()=>{
 const {POST,events}=handler();
 const r=await POST(request(batch(sample)));
 assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);
 assert.deepEqual(await r.json(),{results:[{index:0,status:'saved'}],aiCalls:0,sent:0,paidActions:0,visibilityScore:null,measurementStarted:false});
 assert.equal(events.reads,1);assert.equal(events.saved.length,1);assert.equal(events.saved[0].sourceReview.facts[0].excerpt,sample.excerpt);
});
test('unauthorized, missing and cross origin, rate limited, invalid body and missing DB never fetch or write',async()=>{
 for(const [override,req,status] of [
  [{requireAdmin:async()=>Response.json({}, {status:401})},request(batch(sample)),401],
  [{},request(batch(sample),null),403],
  [{},request(batch(sample),'https://evil.test'),403],
  [{checkRateLimit:()=>Response.json({}, {status:429})},request(batch(sample)),429],
  [{},request(batch({...sample,score:5})),400],
  [{databaseReady:()=>false},request(batch(sample)),503],
 ]){const {POST,events}=handler(override);const r=await POST(req);assert.equal(r.status,status);assert.match(r.headers.get('cache-control'),/no-store/);assert.equal(events.reads,0);assert.equal(events.saved.length,0)}
});
test('partial verification and storage failure reported distinctly; no fabricated save',async()=>{
 const {POST}=handler({verify:async()=>{throw Error('page unavailable')},save:async()=>{assert.fail('must not save')}});
 assert.deepEqual((await (await POST(request(batch(sample)))).json()).results,[{index:0,status:'not-verified'}]);
 const fail=handler({save:async()=>{throw Error('db unavailable')}});
 assert.deepEqual((await (await fail.POST(request(batch(sample)))).json()).results,[{index:0,status:'not-saved'}]);
});
