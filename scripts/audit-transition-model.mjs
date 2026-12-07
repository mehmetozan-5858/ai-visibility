// Isolated forecast write model. Pass one candidate per prospect from a
// serialized forecast run. Returns only an aggregate and never writes rows.
export async function countForecastTransitions(db, candidates) {
  const {rows} = await db.query(`
    WITH incoming AS (
      SELECT * FROM jsonb_to_recordset($1::jsonb) AS candidate(entity_id text, payload jsonb)
    ), compared AS (
      SELECT incoming.payload, previous.payload AS previous_payload
      FROM incoming
      LEFT JOIN LATERAL (
        SELECT jsonb_build_array(agent, input_snapshot, evidence, policies,
          decision, rationale, outcome) AS payload
        FROM public.decision_audit
        WHERE decision_type = 'opportunity-forecast'
          AND entity_type = 'prospect' AND entity_id = incoming.entity_id
        ORDER BY created_at DESC, id DESC
        LIMIT 1
      ) previous ON true
    )
    SELECT count(*) FILTER (WHERE payload IS DISTINCT FROM previous_payload)::int AS retained,
      count(*) FILTER (WHERE payload IS NOT DISTINCT FROM previous_payload)::int AS repeated
    FROM compared
  `, [JSON.stringify(candidates)]);
  return rows[0];
}
