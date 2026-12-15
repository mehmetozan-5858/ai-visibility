import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument, PDFDict, PDFName } from 'pdf-lib';
import { buildReportResponse } from '../lib/report-pdf.js';

const valid='https://example.com/evidence(s)/long?value='+('a'.repeat(140));
const recorded='https://example.org/report?clause=1#source';

test('customer report carries exact, tappable HTTPS source URLs including wrapped links',async()=>{
 const client={id:'pilot-fixture',name:'Synthetic Pilot'};
 const zeraReview={date:'2026-12-15',query:'example query',geminiReview:[],findings:[{
   title:'Fixture',status:'Source checked',observation:'Synthetic report details.',
   sources:[{label:'Primary source',url:valid},{label:'Unsafe',url:'https://name:password@example.net/secret'},{label:'Not TLS',url:'http://example.com/not-tls'}],
 }]};
 const comparisons=[{clientId:client.id,query:'measurement',createdAt:'2026-12-15',results:[{
  provider:'gemini',status:'source-supported-answer',verified:true,answer:'An observed detail.',
  evidence:{sourceUrl:recorded,observation:'observed detail.'}
 }]}];
 const res=await buildReportResponse({allScans:[],clients:[client],clientId:client.id,pilot:true,zeraReview,comparisons});
 assert.equal(res.headers.get('content-type'),'application/pdf');
 assert.equal(res.headers.get('cache-control'),'no-store');
 const pdf=await PDFDocument.load(await res.arrayBuffer());
 const links=pdf.getPages().flatMap(page=>(page.node.Annots()?.asArray()??[]).map(ref=>{
  const annot=pdf.context.lookup(ref,PDFDict);
  assert.equal(annot.get(PDFName.of('Subtype')).toString(),'/Link');
  const action=annot.lookup(PDFName.of('A'),PDFDict);
  assert.equal(action.get(PDFName.of('S')).toString(),'/URI');
  return action.get(PDFName.of('URI')).decodeText();
 }));
 assert.deepEqual(new Set(links),new Set([valid,recorded]));
 assert.ok(links.filter(x=>x===valid).length>1,'wrapped source remains tappable on every line');
});
