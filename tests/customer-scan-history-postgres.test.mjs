import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {PDFArray,PDFDocument,PDFRawStream,decodePDFRawStream} from 'pdf-lib';
import {buildReportResponse} from '../lib/report-pdf.js';
import {PGlite} from '@electric-sql/pglite';
import {measuredScans} from '../lib/dashboard-snapshot.js';

const source=readFileSync(new URL('../lib/repository.js',import.meta.url),'utf8');
const accountSource=source.split('export async function getClientAccount(clientId){')[1]
  .split('export async function getPaymentByMerchantOid')[0];
const getClientAccount=new Function('withDb',
  'return async function getClientAccount(clientId){'+accountSource);

const scanMethods=['createScan','completeScan'].map(name=>{
  const start=source.indexOf('export async function '+name+'(');
  assert.ok(start>=0);
  return source.slice(start,source.indexOf('\nexport async function ',start+1)).replace('export ','');
}).join('\n');
const useScanRepository=new Function('withDb','crypto',scanMethods+'\nreturn {createScan,completeScan}');

test('customer report keeps one valid older scan beyond 30 pending scans',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`
      CREATE TABLE clients (id text PRIMARY KEY,name text,domain text,plan text,
        competitors jsonb,status text,created_at timestamptz);
      CREATE TABLE scans (id text PRIMARY KEY,client_id text,status text,score integer,
        results jsonb,queries jsonb,created_at timestamptz DEFAULT '2026-12-31T00:00:00Z',completed_at timestamptz);
      CREATE TABLE client_activity (id text,client_id text,event_type text,title text,
        detail text,metadata jsonb,created_at timestamptz);
      CREATE TABLE work_items (id text,client_id text,title text,category text,
        status text,detail text,source text,created_at timestamptz,updated_at timestamptz);
      CREATE TABLE payments (id text,client_id text,reference_code text,method text,
        status text,plan text,currency text,setup_amount integer,monthly_amount integer,
        service_start_consent_at timestamptz,terms_version text,created_at timestamptz,
        reported_at timestamptz,paid_at timestamptz);
      INSERT INTO clients(id) VALUES ('customer'),('other');
      INSERT INTO scans(id,client_id,status,score,created_at) VALUES
        ('earlier','customer','completed',55,'2026-10-01'),
        ('latest-valid','customer','completed',0,'2026-11-01'),
        ('invalid','customer','completed',101,'2026-11-02'),
        ('foreign','other','completed',91,'2026-12-18');
    `);
    for(let day=1;day<=30;day++){
      await db.query('INSERT INTO scans(id,client_id,status,created_at) VALUES ($1,$2,$3,$4)',
        ['pending-'+day,'customer','pending',`2026-12-${String(day).padStart(2,'0')}`]);
    }
    const readAccount=getClientAccount(callback=>callback(db));
    const account=await readAccount('customer');
    assert.equal(account.scans.filter(row=>row.status==='pending').length,30);
    assert.deepEqual(measuredScans(account.scans).map(row=>[row.id,row.score]),[['latest-valid',0]]);
    const readPdfOperators=async account=>{
      const response=await buildReportResponse({
        clientId:account.client.id,
        clients:[account.client],
        allScans:account.scans.map(scan=>({...scan,clientId:account.client.id}))
      });
      assert.equal(response.status,200);
      const pdf=await PDFDocument.load(await response.arrayBuffer());
      return pdf.getPages().flatMap(page=>{
        const contents=page.node.Contents();
        const streams=contents instanceof PDFArray
          ?Array.from({length:contents.size()},(_,index)=>contents.lookup(index,PDFRawStream))
          :[contents];
        return streams.map(stream=>Buffer.from(decodePDFRawStream(stream).decode()).toString('ascii'));
      }).join('\n');
    };
    const pageOperators=await readPdfOperators(account);
    // The score line uses the standard Helvetica font and a hex string text operator.
    const scoreText=score=>'<'+Buffer.from('Kayitli tarama skoru: '+score+'/100').toString('hex').toUpperCase()+'> Tj';
    assert.ok(pageOperators.includes(scoreText(0)));
    assert.ok(!pageOperators.includes(scoreText(91)));

    const {createScan,completeScan}=useScanRepository(callback=>callback(db),{randomUUID});
    const queued=await createScan(account.client.id,['synthetic query']);
    assert.equal(queued.status,'queued');
    assert.equal(queued.persisted,true);
    const completed=await completeScan(queued.id,{provider:'synthetic',score:42});
    assert.equal(completed.clientId,account.client.id);
    const updated=await readAccount('customer');
    assert.equal(updated.scans.length,30);
    assert.equal(updated.activity[0].metadata.previousScanId,'latest-valid');
    assert.equal(updated.activity[0].metadata.previousScore,0);
    assert.equal(updated.activity[0].metadata.delta,42);
    assert.deepEqual(measuredScans(updated.scans).map(row=>[row.id,row.score]),[[queued.id,42]]);
    const updatedOperators=await readPdfOperators(updated);
    assert.ok(updatedOperators.includes(scoreText(42)));
    assert.ok(!updatedOperators.includes(scoreText(0)));
    assert.ok(!updatedOperators.includes(scoreText(91)));
  }finally{
    await db.close();
  }
});
