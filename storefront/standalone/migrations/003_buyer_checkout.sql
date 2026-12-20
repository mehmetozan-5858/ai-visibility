BEGIN;
CREATE TABLE store_buyers (
 id uuid NOT NULL DEFAULT gen_random_uuid(), store_id uuid NOT NULL REFERENCES stores(id),
 username text NOT NULL, password_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(store_id,id), UNIQUE(store_id,username)
);
CREATE TABLE store_buyer_sessions (
 token_hash text PRIMARY KEY, store_id uuid NOT NULL, buyer_id uuid NOT NULL,
 expires_at timestamptz NOT NULL,
 FOREIGN KEY(store_id,buyer_id) REFERENCES store_buyers(store_id,id) ON DELETE CASCADE
);
CREATE TABLE buyer_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL, buyer_id uuid NOT NULL, request_id uuid NOT NULL,
 product_id uuid NOT NULL, size text NOT NULL, quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 10),
 unit_price_cents integer NOT NULL CHECK(unit_price_cents>0),
 title_de text NOT NULL,title_en text NOT NULL,
 status text NOT NULL CHECK(status IN ('reserved','checkout_open','test_paid','expired','test_shipped','refund_pending','test_refunded')),
 stripe_session_id text UNIQUE, checkout_url text, payment_intent text UNIQUE,
 tracking text, refund_id text UNIQUE, refund_started_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(store_id,buyer_id,request_id),
 FOREIGN KEY(store_id,buyer_id) REFERENCES store_buyers(store_id,id),
 FOREIGN KEY(store_id,product_id,size) REFERENCES storefront_variants(client_id,product_id,size)
);
CREATE TABLE buyer_payment_events (
 event_id text PRIMARY KEY, store_id uuid NOT NULL REFERENCES stores(id),
 order_id uuid NOT NULL REFERENCES buyer_orders(id), received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX buyer_orders_owner ON buyer_orders(store_id,buyer_id,created_at);
CREATE INDEX buyer_sessions_expiry ON store_buyer_sessions(expires_at);
COMMIT;
-- Test-mode orders only; no live charges, real addresses or carrier labels.
