import {contactPageUrl,readOfficialPage} from './contact-page-verification.js';
import {visibleText} from './source-review.js';
import {inspectOfficialHtml} from './website-inspection.js';

// Strictly limited to user-supplied official business pages. This is a
// discovery-intake lane, not an AI visibility measurement or registry proof.
const KEYS=['name','domain','country','city','sector','sourceUrl','excerpt'];
const normalize=s=>String(s).normalize('NFKC').replace(/\s+/g,' ').trim();
const fold=s=>normalize(s).toLowerCase();
function bounded(x,min,max){
 if(typeof x!=='string'||x.length>max||normalize(x).length<min||/[\u0000-\u001f\u007f]/.test(x))throw Error('invalid-candidate-field');
 return normalize(x);
}
function host(raw){
 const x=bounded(raw,4,253).toLowerCase().replace(/^www\./,'');
 if(!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(x))throw Error('invalid-official-domain');
 return x;
}
function exactPage(raw,domain){
 const u=contactPageUrl(raw,domain);
 if(u.hostname.toLowerCase().replace(/^www\./,'')!==domain||u.search||u.hash)throw Error('invalid-official-source-url');
 return u.href;
}
function containsName(text,name){
 const hay=fold(text),token=fold(name);
 for(let i=hay.indexOf(token);i>=0;i=hay.indexOf(token,i+token.length)){
  if(!(/[\p{L}\p{N}]/u.test(hay[i-1]||''))&&!(/[\p{L}\p{N}]/u.test(hay[i+token.length]||'')))return true;
 }
 return false;
}
export function officialProspectBatch(body){
 if(!body||!Array.isArray(body.candidates)||!body.candidates.length||body.candidates.length>5||Object.keys(body).some(k=>k!=='candidates'))throw Error('invalid-candidate-batch');
 const names=new Set(),domains=new Set();
 return body.candidates.map(x=>{
  if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==KEYS.length||KEYS.some(k=>!Object.hasOwn(x,k)))throw Error('invalid-candidate-fields');
  const name=bounded(x.name,3,160),domain=host(x.domain),country=bounded(x.country,2,80),
   city=bounded(x.city,2,80),sector=bounded(x.sector,3,120),excerpt=bounded(x.excerpt,20,240);
  if(/@|mailto:|tel:|https?:\/\//i.test(excerpt))throw Error('contact-or-link-not-allowed-in-excerpt');
  const sourceUrl=exactPage(bounded(x.sourceUrl,8,2000),domain);
  if(names.has(fold(name))||domains.has(domain))throw Error('duplicate-candidate');
  names.add(fold(name));domains.add(domain);
  return {name,domain,country,city,sector,sourceUrl,excerpt};
 });
}
export async function verifyOfficialProspect(candidate,{read=readOfficialPage,now=()=>new Date()}={}){
 const page=await read(candidate.sourceUrl,candidate.domain,{timeout:5000,signal:AbortSignal.timeout(6000)});
 const sourceUrl=exactPage(page.url,candidate.domain);
 const checkedAt=now().toISOString();
 // Existing HTML inspector rejects challenge pages, non-HTML and suspect pages.
 inspectOfficialHtml(page,checkedAt);
 const text=visibleText(page.html);
 if(!containsName(text,candidate.name)||!fold(text).includes(fold(candidate.excerpt)))throw Error('name-or-excerpt-not-on-official-page');
 const {name,domain,country,city,sector,excerpt}=candidate;
 return {name,domain,country,city,sector,source:sourceUrl,
  sourceReview:{method:'manual-source-review-v1',checkedAt,facts:[{sourceUrl,excerpt}],
   scope:'Resmî HTML sayfasında işletme adı ve alıntı yeniden bulundu. Ülke, şehir ve sektör başvuranın aday etiketleridir; şirket sicili, AI görünürlüğü, ticari ihtiyaç, temas izni veya müşteri statüsü doğrulanmadı.'}};
}
// Production storage is deliberately independent of qualification, contact,
// payment, and AI services. Serialize imports and never overwrite an existing
// name/domain. Other historical intake paths retain their existing behavior.
export async function persistOfficialProspect(pool,verified){
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(741852966)');
  const existing=(await client.query(`SELECT id FROM prospects
   WHERE lower(btrim(name))=lower(btrim($1))
   OR lower(regexp_replace(split_part(regexp_replace(btrim(domain),'^https?://','','i'),'/',1),'^www\\.','','i'))=$2 LIMIT 1`,[verified.name,verified.domain])).rows[0];
  if(existing){await client.query('COMMIT');return {status:'existing'};}
  const id=crypto.randomUUID();
  const row=(await client.query(`INSERT INTO prospects(id,name,domain,country,city,sector,source,source_review)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb) RETURNING id,status,score,qualification_score`,
   [id,verified.name,verified.domain,verified.country,verified.city,verified.sector,verified.source,JSON.stringify(verified.sourceReview)])).rows[0];
  if(!row||row.status!=='new'||row.score!==null||row.qualification_score!==null)throw Error('unexpected-import-state');
  await client.query('COMMIT');return {status:'saved'};
 }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error}
 finally{client.release()}
}
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const response=(body,status=200)=>Response.json(body,{status,headers});
const secured=res=>{for(const [key,value] of Object.entries(headers))res.headers.set(key,value);return res;};
export function createOfficialProspectImportHandler({requireAdmin,enforceSameOrigin,checkRateLimit,databaseReady,save,verify=verifyOfficialProspect}){
 return async function POST(req){
  const denied=await requireAdmin(req);if(denied)return secured(denied);
  // This browser-based POST must explicitly supply its same-origin header.
  if(!req.headers.get('origin'))return response({error:'Geçersiz istek kaynağı.'},403);
  const origin=enforceSameOrigin(req);if(origin)return secured(origin);
  const limited=checkRateLimit(req,{bucket:'official-prospect-import',limit:5,windowMs:60000});if(limited)return secured(limited);
  let rows;
  try{
   if(Number(req.headers.get('content-length'))>16000)return response({error:'Dosya çok büyük.'},413);
   const raw=await req.text();if(Buffer.byteLength(raw)>16000)return response({error:'Dosya çok büyük.'},413);
   rows=officialProspectBatch(JSON.parse(raw));
  }catch{return response({error:'En fazla 5 aday; yalnız işletme, alan adı, ülke, şehir, sektör, resmî HTTPS URL ve kaynak alıntısı kabul edilir.'},400);}
  if(!databaseReady())return response({error:'Kalıcı veritabanı hazır değil; aday kaydedilmedi.'},503);
  const results=[];
  for(const [index,row] of rows.entries()){
   let verified;
   try{verified=await verify(row)}catch{results.push({index,status:'not-verified'});continue}
   try{const result=await save(verified);if(!['saved','existing'].includes(result?.status))throw Error('not-persisted');
    results.push({index,status:result.status});
   }catch{results.push({index,status:'not-saved'})}
  }
  return response({results,aiCalls:0,sent:0,paidActions:0,visibilityScore:null,measurementStarted:false});
 };
}
