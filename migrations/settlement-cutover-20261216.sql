-- One-time transition. Never import historical labels into verified revenue.
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE TABLE public.verified_customer_settlements (
  payment_id UUID PRIMARY KEY REFERENCES public.payments(id) ON DELETE RESTRICT,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  paddle_event_id TEXT NOT NULL UNIQUE REFERENCES public.paddle_live_events(event_id),
  transaction_id TEXT NOT NULL UNIQUE,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT verified_settlements_paddle_event CHECK (paddle_event_id ~ '^(evt|ntfsimevt)_[a-z0-9]+$'),
  CONSTRAINT verified_settlements_transaction CHECK (transaction_id ~ '^txn_[a-z0-9]+$')
);
CREATE INDEX verified_customer_settlements_client_idx
  ON public.verified_customer_settlements(client_id);
CREATE TABLE public.preexisting_bank_access_20261216 (
 payment_id uuid PRIMARY KEY, client_id uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.preexisting_bank_access_20261216(payment_id,client_id)
SELECT p.id,p.client_id FROM public.payments p JOIN public.clients c ON c.id=p.client_id
WHERE p.method='bank-transfer' AND p.status='paid' AND c.status<>'payment-review';
DO $$ BEGIN
 IF (SELECT count(*)<>17 OR count(DISTINCT client_id)<>1 OR md5(string_agg(payment_id::text||client_id::text,',' ORDER BY payment_id))<>'543ecf7a45c17b49081a9dbd818f6217' FROM public.preexisting_bank_access_20261216)
 THEN RAISE EXCEPTION 'Existing grants changed; abort'; END IF;
END $$;
REVOKE ALL ON public.preexisting_bank_access_20261216, public.verified_customer_settlements FROM PUBLIC;
COMMIT;
