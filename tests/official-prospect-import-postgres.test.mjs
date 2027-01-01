import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {persistOfficialProspect} from '../lib/official-prospect-import.mjs';
test('isolated PostgreSQL-compatible import preserves existing row, stamps evidence, and leaves score/qualification/contact empty',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`CREATE TABLE prospects(id UUID PRIMARY KEY,name TEXT NOT NULL,domain TEXT NOT NULL,country TEXT NOT NULL,city TEXT NOT NULL,sector TEXT NOT NULL,source TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'new',score INT,qualification_score INT,source_review JSONB NOT NULL DEFAULT '{}',contact_email TEXT NOT NULL DEFAULT '');`);
  const pool={connect:async()=>({query:(sql,values)=>db.query(sql,values),release(){}})};
  const verified={name:'Example Precision Engineering',domain:'example.test',country:'United Kingdom',city:'London',sector:'Engineering consulting',source:'https://example.test/about',sourceReview:{method:'manual-source-review-v1',checkedAt:'2027-01-01T19:00:00Z',facts:[{sourceUrl:'https://example.test/about',excerpt:'We design industrial machinery for manufacturing customers.'}]}};
  assert.deepEqual(await persistOfficialProspect(pool,verified),{status:'saved'});
  let rows=(await db.query('SELECT * FROM prospects')).rows;
  assert.equal(rows.length,1);assert.equal(rows[0].score,null);assert.equal(rows[0].qualification_score,null);assert.equal(rows[0].contact_email,'');assert.deepEqual(rows[0].source_review,verified.sourceReview);
  assert.deepEqual(await persistOfficialProspect(pool,{...verified,name:'Different name, same domain'}),{status:'existing'});
  assert.deepEqual(await persistOfficialProspect(pool,{...verified,domain:'different.test'}),{status:'existing'});
  rows=(await db.query('SELECT * FROM prospects')).rows;
  assert.equal(rows.length,1);assert.equal(rows[0].name,verified.name);assert.equal(rows[0].source,verified.source);
 }finally{await db.close()}
});
