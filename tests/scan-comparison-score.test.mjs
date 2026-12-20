import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';

const source = readFileSync(new URL('../lib/repository.js', import.meta.url), 'utf8');
const comparison = source.match(/export (async function getScanComparison[\s\S]*?\n})/);
assert.ok(comparison, 'scan comparison repository function missing');

test('scan comparison skips missing and invalid scores while preserving a zero baseline', async () => {
 const db = new DatabaseSync(':memory:');
 try {
  db.exec(`
   CREATE TABLE scans(id text, client_id text, status text, score integer,
    results text, completed_at integer, created_at integer);
   INSERT INTO scans VALUES
    ('invalid','subject','completed',101,NULL,5,5),
    ('unknown','subject','completed',NULL,NULL,4,4),
    ('recent','subject','completed',42,NULL,3,3),
    ('baseline','subject','completed',0,NULL,2,2),
    ('foreign','other','completed',99,NULL,6,6);
  `);
  const withDb = operation => operation({
   query: (sql, [id]) => ({rows: db.prepare(sql).all({'$1': id})}),
  });
  const read = new Function('withDb', comparison[1] + '\nreturn getScanComparison;')(withDb);
  const result = await read('subject');
  assert.deepEqual([result.previous.id, result.current.id, result.delta], ['baseline','recent',42]);
  assert.equal(await read('other'), null);
 } finally {
  db.close();
 }
});
