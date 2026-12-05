import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {summarizeAuditRepeats} from '../scripts/audit-repeat-summary.mjs';

test('audit repeat summary preserves changed evidence and returns only aggregates', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE decision_audit (
        id int, created_at timestamptz, decision_type text, entity_type text, entity_id text,
        agent text, input_snapshot jsonb, evidence jsonb, policies jsonb, decision jsonb,
        rationale text, outcome jsonb
      );
      INSERT INTO decision_audit
      SELECT seq, '2026-12-05'::timestamptz, 'opportunity-forecast', entity_type, 'fixture',
        'forecast', '{}', evidence::jsonb, '[]', '{}', '', '{}'
      FROM (VALUES (1,'prospect','{}'),(2,'prospect','{}'),(3,'prospect','{"changed":true}'),
        (4,'other','{"changed":true}'),(5,'prospect','{"changed":true}')) v(seq,entity_type,evidence);
    `);
    const result = await summarizeAuditRepeats(db, '2026-12-05');
    assert.deepEqual(result, {
      rows: [{decisionType: 'opportunity-forecast', records: 5, repeats: 2}],
      capped: false,
    });
    assert.deepEqual(await summarizeAuditRepeats(db, '2026-12-06'), {rows: [], capped: false});
    assert.equal((await db.query('SELECT count(*)::int AS records FROM decision_audit')).rows[0].records, 5);
  } finally {
    await db.close();
  }
});
