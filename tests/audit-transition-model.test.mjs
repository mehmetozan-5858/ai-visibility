import assert from 'node:assert/strict';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {countForecastTransitions} from '../scripts/audit-transition-model.mjs';

test('forecast model preserves first observations, reversals and evidence changes', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE decision_audit (
        id int, created_at timestamptz, decision_type text, entity_type text, entity_id text,
        agent text, input_snapshot jsonb, evidence jsonb, policies jsonb, decision jsonb,
        rationale text, outcome jsonb
      );
      INSERT INTO decision_audit VALUES
        (1,'2026-12-05','opportunity-forecast','prospect','a','forecast','{}','{}','[]','{"priority":1}','','{}'),
        (2,'2026-12-05','opportunity-forecast','prospect','a','forecast','{}','{}','[]','{"priority":2}','','{}');
    `);
    await db.exec(`
      INSERT INTO decision_audit VALUES
        (3,'2026-12-06','next-best-action','prospect','a','forecast','{}','{}','[]','{"priority":3}','','{}'),
        (4,'2026-12-06','opportunity-forecast','company','a','forecast','{}','{}','[]','{"priority":3}','','{}');
    `);
    const candidate = (entity_id, priority, evidence = {}) => ({
      entity_id,
      payload: ['forecast', {}, evidence, [], {priority}, '', {}],
    });
    await assert.rejects(countForecastTransitions(db, [candidate('a', 2), candidate('a', 1)]),
      /one forecast candidate per prospect/);
    await assert.rejects(countForecastTransitions(db, [{entity_id: 'a'}]), /seven audit payload fields/);
    assert.deepEqual(await countForecastTransitions(db, []), {retained: 0, repeated: 0});
    assert.deepEqual(await countForecastTransitions(db, [candidate('a', 2), candidate('b', 2)]),
      {retained: 1, repeated: 1});
    assert.deepEqual(await countForecastTransitions(db, [candidate('a', 3)]),
      {retained: 1, repeated: 0});
    assert.deepEqual(await countForecastTransitions(db, [candidate('a', 1)]),
      {retained: 1, repeated: 0});
    assert.deepEqual(await countForecastTransitions(db, [candidate('a', 2, {changed: true})]),
      {retained: 1, repeated: 0});
    assert.equal((await db.query('SELECT count(*)::int AS total FROM decision_audit')).rows[0].total, 4);
  } finally {
    await db.close();
  }
});
