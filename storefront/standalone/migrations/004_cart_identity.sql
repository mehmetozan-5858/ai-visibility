BEGIN;
ALTER TABLE store_buyers ADD COLUMN email text, ADD COLUMN email_verified_at timestamptz;
CREATE UNIQUE INDEX store_buyers_email ON store_buyers(store_id,email) WHERE email IS NOT NULL;
CREATE TABLE buyer_identity_tokens (
 token_hash text PRIMARY KEY, store_id uuid NOT NULL, buyer_id uuid NOT NULL,
 purpose text NOT NULL CHECK(purpose IN ('verify','reset')),
 expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(store_id,buyer_id) REFERENCES store_buyers(store_id,id) ON DELETE CASCADE
);
CREATE INDEX buyer_identity_owner ON buyer_identity_tokens(store_id,buyer_id,purpose);
CREATE TABLE buyer_cart_items (
 store_id uuid NOT NULL, buyer_id uuid NOT NULL, product_id uuid NOT NULL,
 size text NOT NULL, quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 10),
 PRIMARY KEY(store_id,buyer_id,product_id,size),
 FOREIGN KEY(store_id,buyer_id) REFERENCES store_buyers(store_id,id),
 FOREIGN KEY(store_id,product_id,size) REFERENCES storefront_variants(client_id,product_id,size)
);
ALTER TABLE buyer_orders ADD COLUMN total_cents bigint;
UPDATE buyer_orders SET total_cents=unit_price_cents::bigint*quantity;
ALTER TABLE buyer_orders ALTER COLUMN total_cents SET NOT NULL;
ALTER TABLE buyer_orders ADD CHECK(total_cents>0 AND total_cents<=2147483647);
ALTER TABLE buyer_orders ADD COLUMN cart_checkout boolean NOT NULL DEFAULT false;
ALTER TABLE buyer_orders ADD COLUMN shipping_cents integer NOT NULL DEFAULT 0 CHECK(shipping_cents BETWEEN 0 AND 100000);
CREATE TABLE buyer_policy_snapshots (
 store_id uuid NOT NULL REFERENCES stores(id), version text NOT NULL, profile_json text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(store_id,version)
);
ALTER TABLE buyer_orders ADD COLUMN policy_version text;
ALTER TABLE buyer_orders ADD FOREIGN KEY(store_id,policy_version) REFERENCES buyer_policy_snapshots(store_id,version);
ALTER TABLE buyer_orders ADD COLUMN shipping_country text CHECK(shipping_country IS NULL OR shipping_country='DE');
ALTER TABLE buyer_orders ADD CONSTRAINT buyer_order_store_key UNIQUE(store_id,id);
CREATE TABLE buyer_order_lines (
 store_id uuid NOT NULL, order_id uuid NOT NULL, product_id uuid NOT NULL,
 size text NOT NULL, quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 10),
 unit_price_cents integer NOT NULL CHECK(unit_price_cents>0),
 title_de text NOT NULL,title_en text NOT NULL,
 PRIMARY KEY(store_id,order_id,product_id,size),
 FOREIGN KEY(store_id,order_id) REFERENCES buyer_orders(store_id,id),
 FOREIGN KEY(store_id,product_id,size) REFERENCES storefront_variants(client_id,product_id,size)
);
INSERT INTO buyer_order_lines SELECT store_id,id,product_id,size,quantity,unit_price_cents,title_de,title_en FROM buyer_orders;
COMMIT;
