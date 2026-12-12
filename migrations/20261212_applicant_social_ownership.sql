-- Durable business ownership evidence. A row is not a DNS proof, entitlement or provider authorization.
CREATE TABLE IF NOT EXISTS public.applicant_social_ownership (
 lead_id uuid NOT NULL REFERENCES public.customer_leads(id),
 client_id uuid NOT NULL REFERENCES public.clients(id),
 platform text NOT NULL CHECK (platform = 'instagram'),
 profile_handle text NOT NULL CHECK (profile_handle ~ '^[a-z0-9_.]{1,30}$'),
 evidence_method text NOT NULL CHECK (evidence_method = 'operator-observed-bio-challenge'),
 review_reference uuid NOT NULL UNIQUE,
 verified_at timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz,
 PRIMARY KEY (lead_id,platform),
 UNIQUE (platform,profile_handle)
);
ALTER TABLE public.applicant_social_ownership ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.applicant_social_ownership FROM PUBLIC;
