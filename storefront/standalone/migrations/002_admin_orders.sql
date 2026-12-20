BEGIN;
CREATE TABLE store_admin_accounts (
 store_id uuid NOT NULL REFERENCES stores(id),
 username text NOT NULL,
 password_hash text NOT NULL,
 PRIMARY KEY(store_id,username)
);
CREATE TABLE store_admin_sessions (
 token_hash text PRIMARY KEY,
 store_id uuid NOT NULL,
 username text NOT NULL,
 expires_at timestamptz NOT NULL,
 FOREIGN KEY(store_id,username) REFERENCES store_admin_accounts(store_id,username) ON DELETE CASCADE
);
CREATE INDEX store_admin_sessions_expiry ON store_admin_sessions(expires_at);
CREATE TABLE storefront_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL REFERENCES stores(id),
 request_id uuid NOT NULL,
 product_id uuid NOT NULL,
 size text NOT NULL,
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 10),
 unit_price_cents integer NOT NULL CHECK(unit_price_cents>=0),
 title_de text NOT NULL,
 title_en text NOT NULL,
 status text NOT NULL CHECK(status IN ('sandbox_pending','sandbox_paid','sandbox_shipped','sandbox_cancelled')),
 tracking text,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(store_id,request_id),
 FOREIGN KEY(store_id,product_id,size) REFERENCES storefront_variants(client_id,product_id,size)
);
COMMIT;
-- Only synthetic checkout is supported. No actual payments or personal delivery data.
