import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument, PDFArray, PDFDict, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { buildZeraChannelReport, zeraInstagram } from '../lib/zera-channel-report.mjs';
import { buildReportResponse } from '../lib/report-pdf.js';

const valid='https://example.com/evidence(s)/long?value='+('a'.repeat(140));
const recorded='https://example.org/report?clause=1#source';

function targets(pdf){
 return pdf.getPages().flatMap(page=>(page.node.Annots()?.asArray()??[]).map(ref=>{
  const annot=pdf.context.lookup(ref,PDFDict);
  assert.equal(annot.get(PDFName.of('Subtype')).toString(),'/Link');
  const [left,bottom,right,top]=annot.lookup(PDFName.of('Rect'),PDFArray).asArray().map(v=>v.asNumber());
  assert.ok(42<=left && left<right && right<=page.getWidth()-42);
  assert.ok(70<=bottom && bottom<top && top<=page.getHeight()-88);
  const action=annot.lookup(PDFName.of('A'),PDFDict);
  assert.equal(action.get(PDFName.of('S')).toString(),'/URI');
  return action.get(PDFName.of('URI')).decodeText();
 }));
}

function pageContent(pdf){
 return pdf.getPages().flatMap(page=>page.node.Contents().asArray().map(ref=>
  Buffer.from(decodePDFRawStream(pdf.context.lookup(ref,PDFRawStream)).decode()).toString('ascii')
 )).join('\n');
}

test('customer report keeps long HTTPS destinations in actions only, not the visible captions',async()=>{
 const client={id:'pilot-fixture',name:'Synthetic Pilot'};
 const zeraReview={date:'2026-12-15',query:'example query',geminiReview:[],findings:[{
   title:'Fixture',status:'Source checked',observation:'Synthetic report details.',
   sources:[{label:'Primary source',url:valid},{label:'Unsafe',url:'https://name:password@example.net/secret'},{label:'Not TLS',url:'http://example.com/not-tls'},
    {label:'Script',url:'javascript:alert(1)'},{label:'Too long',url:valid+'a'.repeat(2000)}],
 }]};
 const comparisons=[{clientId:client.id,query:'measurement',createdAt:'2026-12-15',results:[{
  provider:'gemini',status:'source-supported-answer',verified:true,answer:'An observed detail.',
  evidence:{sourceUrl:recorded,observation:'observed detail.'}
 }]}];
 const res=await buildReportResponse({allScans:[],clients:[client],clientId:client.id,pilot:true,zeraReview,comparisons});
 assert.equal(res.headers.get('content-type'),'application/pdf');
 assert.equal(res.headers.get('cache-control'),'no-store');
 const pdf=await PDFDocument.load(await res.arrayBuffer());
 assert.deepEqual(targets(pdf),[valid,recorded]);
 const streams=pageContent(pdf);
 const encoded=text=>Buffer.from(text,'latin1').toString('hex').toUpperCase();
 assert.ok(streams.includes(encoded('Primary source · example.com')));
 assert.ok(!streams.includes(encoded('https://')));
 assert.ok(!streams.includes(encoded('value=')));
});

test('ZERA captions preserve source order, duplicates and exact destinations, one action per source',async()=>{
 const zeraReview=buildZeraChannelReport(zeraInstagram);
 const expected=[...zeraReview.findings,...zeraReview.geminiReview].flatMap(item=>item.sources.map(s=>s.url));
 const res=await buildReportResponse({allScans:[],clients:[{id:'sample',name:'ZERA Clothing'}],clientId:'sample',pilot:true,zeraReview});
 const pdf=await PDFDocument.load(await res.arrayBuffer());
 assert.deepEqual(targets(pdf),expected);
 assert.ok(!pageContent(pdf).includes(Buffer.from('https://').toString('hex').toUpperCase()));
});
