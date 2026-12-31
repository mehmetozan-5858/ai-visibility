/** Read-only customer-scoped evidence; no ranks or scores are inferred. */
export function comparisonReportRows(rows,clientId,{includeFreeEvidence=false}={}){
 if(!clientId)return [];
 return (Array.isArray(rows)?rows:[]).filter(row=>row?.clientId===clientId).map(row=>({
  clientId,query:String(row.query||'').slice(0,500),createdAt:row.createdAt,
  ...(includeFreeEvidence && typeof row.pilotBrandMentioned === 'boolean' ? {pilotBrandMentioned: row.pilotBrandMentioned} : {}),
  results:(Array.isArray(row.results)?row.results:[]).filter(r=>r&&
   (['gemini','openai','perplexity'].includes(r.provider)||
    (includeFreeEvidence&&r.provider==='openrouter'&&r.status==='answer-received-unverified'))&&
   ['source-supported-answer','answer-received-unverified'].includes(r.status)&&typeof r.answer==='string'&&r.answer.trim()).slice(0,3).map(r=>{
   let sourceUrl=null;
   try{const u=new URL(r.evidence?.sourceUrl);if(u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=2000)sourceUrl=u.href}catch{}
   const observation=typeof r.evidence?.observation==='string'?r.evidence.observation.trim():'';
   const supported=r.verified===true&&r.status==='source-supported-answer'&&Boolean(sourceUrl&&observation)&&observation.length<=1200&&r.answer.slice(0,2000).includes(observation);
   return {status:supported?'source-supported-answer':'answer-received-unverified',verified:supported,evidence:supported?{sourceUrl,observation}:null,provider:r.provider,answer:r.answer.slice(0,2000),supported,sourceUrl:supported?sourceUrl:null,observation:supported?observation:null};
  })
 })).filter(row=>row.results.length).slice(0,20);
}
function freeEvidenceReportRows(runs,clientId){
 // A response can be replayed across runs. Keep its newest valid copy per customer.
 const seenResponses=new Set();
 return runs.filter(run=>run?.clientId===clientId&&run.result?.measurementPolicy==='verified-zero-price-only')
  .sort(newestEvidenceFirst).flatMap(run=>{
   let accepted=0;
   return (Array.isArray(run.result.observations)?run.result.observations:[])
   .filter(item=>item?.provider==='OpenRouter'&&item.mode==='openrouter-free-api-no-search'
    &&typeof item.model==='string'&&/^[^/\s]+\/[^/\s]+:free$/.test(item.model)
    &&typeof item.responseId==='string'&&item.responseId.trim()
    &&item.usage?.cost?.total_cost===0&&item.truncated===false&&item.brandPrompted===false
    &&typeof item.query==='string'&&item.query.trim()&&typeof item.text==='string'&&item.text.trim()).filter(item=>{
    if(accepted===2)return false;
    const responseId=item.responseId.trim();
    if(seenResponses.has(responseId))return false;
    seenResponses.add(responseId);
    accepted++;
    return true;
   })
   .map(item=>({clientId,query:item.query.slice(0,500),createdAt:run.createdAt,
    ...(run.result.automationKind==='pilot-first' && run.result.measurementOrigin==='scheduler' &&
      typeof item.brandMentioned==='boolean' ? {pilotBrandMentioned:item.brandMentioned} : {}),results:[{
    provider:'openrouter',answer:item.text.slice(0,2000),status:'answer-received-unverified',
    verified:false,supported:false,evidence:null,sourceUrl:null,observation:null
   }]}));
  });
}
function newestEvidenceFirst(a,b){
 const aTime=a.createdAt==null?NaN:new Date(a.createdAt).getTime();
 const bTime=b.createdAt==null?NaN:new Date(b.createdAt).getTime();
 if(!Number.isFinite(aTime))return Number.isFinite(bTime)?1:0;
 if(!Number.isFinite(bTime))return -1;
 return bTime-aTime;
}
// Bound the read, not the display. Invalid/replayed rows must not hide valid
// older evidence. A saturated window with fewer than 20 usable rows is
// indeterminate, not evidence that no older valid answers exist.
const HISTORY_WINDOW=200;
function boundedHistory(rows,normalize){
 const valid=normalize(rows.slice(0,HISTORY_WINDOW));
 if(rows.length>HISTORY_WINDOW&&valid.length<20)
  throw Error('Comparison evidence history exceeds verification window');
 return valid.slice(0,20);
}
export async function readCustomerComparisonReport(pool,clientId){
 if(!clientId)throw Error('Customer identity required');
 const exists=await pool.query("SELECT to_regclass('public.ai_provider_comparisons') AS name,to_regclass('public.answer_evidence_runs') AS free_evidence");
 const tables=exists.rows[0]||{};
 const [legacy,free]=await Promise.all([
  tables.name?pool.query('SELECT client_id AS "clientId",query,results,created_at AS "createdAt" FROM public.ai_provider_comparisons WHERE client_id=$1 ORDER BY created_at DESC NULLS LAST,id DESC LIMIT 201',[clientId]):{rows:[]},
  tables.free_evidence?pool.query(`SELECT entity_id AS "clientId",created_at AS "createdAt",result FROM public.answer_evidence_runs
   WHERE entity_type='client' AND entity_id=$1 AND result->>'measurementPolicy'='verified-zero-price-only'
   ORDER BY created_at DESC NULLS LAST,id DESC LIMIT 201`,[clientId]):{rows:[]}
 ]);
 return [...boundedHistory(legacy.rows,rows=>comparisonReportRows(rows,clientId)),
  ...boundedHistory(free.rows,rows=>freeEvidenceReportRows(rows,clientId))]
  .sort(newestEvidenceFirst).slice(0,20);
}
