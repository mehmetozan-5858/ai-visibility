// Social ownership is deliberately separate from DNS proof and access entitlement.
export async function hasVerifiedCustomerInstagram(pool,clientId){
 if(typeof clientId!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(clientId))return false;
 const {rows}=await pool.query(`SELECT true AS verified
  FROM public.applicant_social_ownership s
  JOIN public.customer_leads l ON l.id=s.lead_id
  JOIN public.lead_email_challenges e ON e.lead_id=l.id AND e.email=lower(l.email)
  WHERE s.client_id=$1 AND s.platform='instagram' AND s.revoked_at IS NULL
    AND e.verified_at IS NOT NULL AND e.consumed_at IS NOT NULL
    AND l.website ~* '^https://(www\\.)?instagram\\.com/'
    AND regexp_replace(lower(l.website),'^https://(www\\.)?instagram\\.com/','') IN (s.profile_handle,s.profile_handle||'/')
  LIMIT 1`,[clientId]);
 return rows[0]?.verified===true;
}
