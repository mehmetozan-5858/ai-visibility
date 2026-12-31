import {normalizedBusinessDomain} from './customer-assessment-candidates.mjs';

export async function readLinkedPilotAssessment(pool,{clientId,leadId}){
 if(!clientId||!leadId)return null;
 const {rows}=await pool.query(`SELECT l.website,p.id,p.name,p.domain,p.country,p.city,p.sector,
    a.verified_domain AS "verifiedDomain"
    FROM public.applicant_assessment_links a
    JOIN public.customer_leads l ON l.id=a.lead_id
    JOIN public.client_credentials c ON lower(c.email)=lower(l.email)
    JOIN public.clients u ON u.id=c.client_id AND u.status='active'
    JOIN public.client_pilot_access pa ON pa.client_id=c.client_id AND lower(pa.email)=lower(c.email)
    JOIN public.prospects p ON p.id=a.prospect_id
    WHERE a.lead_id::text=$1 AND c.client_id::text=$2 AND a.revoked_at IS NULL AND a.verified_at IS NOT NULL
      AND pa.revoked_at IS NULL AND pa.expires_at>now()
      AND EXISTS (SELECT 1 FROM public.lead_email_challenges ec
        WHERE ec.lead_id=l.id AND ec.email=lower(l.email)
          AND ec.verified_at IS NOT NULL AND ec.consumed_at IS NOT NULL)
    LIMIT 2`,[leadId,clientId]);
 if(rows.length!==1)return null;
 const row=rows[0],domain=normalizedBusinessDomain(row.website);
 return domain&&domain===normalizedBusinessDomain(row.domain)&&domain===row.verifiedDomain?row:null;
}
