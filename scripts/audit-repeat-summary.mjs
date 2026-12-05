// Aggregate-only diagnostic for the two highest-volume decision streams.
export async function summarizeAuditRepeats(pool, since) {
  const {rows} = await pool.query(`
    WITH recent AS (
      SELECT * FROM public.decision_audit
      WHERE created_at >= $1
        AND decision_type IN ('opportunity-forecast', 'next-best-action')
      ORDER BY created_at DESC, id DESC LIMIT 50000
    ), ordered AS (
      SELECT decision_type,
        jsonb_build_array(agent, input_snapshot, evidence, policies, decision, rationale, outcome) AS payload,
        lag(jsonb_build_array(agent, input_snapshot, evidence, policies, decision, rationale, outcome)) OVER (
          PARTITION BY decision_type, entity_type, entity_id ORDER BY created_at, id
        ) AS previous
      FROM recent
    )
    SELECT decision_type AS "decisionType", count(*)::int AS records,
      count(*) FILTER (WHERE payload = previous)::int AS repeats
    FROM ordered GROUP BY decision_type ORDER BY decision_type
  `, [since]);
  return {rows, capped: rows.reduce((sum, row) => sum + row.records, 0) === 50000};
}
