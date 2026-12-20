-- Review-only migration; do not apply automatically.
CREATE TABLE IF NOT EXISTS storefront_products (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 client_id uuid NOT NULL REFERENCES clients(id),
 title_de text NOT NULL CHECK (length(trim(title_de)) BETWEEN 1 AND 200),
 title_en text NOT NULL CHECK (length(trim(title_en)) BETWEEN 1 AND 200),
 description_de text NOT NULL DEFAULT '',
 description_en text NOT NULL DEFAULT '',
 price_cents integer CHECK (price_cents >= 0),
 currency text NOT NULL DEFAULT 'EUR' CHECK (currency = 'EUR'),
 published boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (client_id,id)
);
CREATE TABLE IF NOT EXISTS storefront_variants (
 client_id uuid NOT NULL,
 product_id uuid NOT NULL,
 size text NOT NULL CHECK (length(trim(size)) BETWEEN 1 AND 40),
 stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
 PRIMARY KEY(client_id,product_id,size),
 FOREIGN KEY(client_id,product_id) REFERENCES storefront_products(client_id,id)
);
CREATE TABLE IF NOT EXISTS storefront_images (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 client_id uuid NOT NULL,
 product_id uuid NOT NULL,
 image_url text NOT NULL CHECK (image_url LIKE 'https://%'),
 alt_de text NOT NULL DEFAULT '',
 alt_en text NOT NULL DEFAULT '',
 position integer NOT NULL DEFAULT 0 CHECK(position >= 0),
 approved boolean NOT NULL DEFAULT false,
 FOREIGN KEY(client_id,product_id) REFERENCES storefront_products(client_id,id)
);
CREATE INDEX IF NOT EXISTS storefront_products_client_idx ON storefront_products(client_id,published);
-- Server authorization and restricted database roles must be implemented
-- and tested before exposing any catalog API or applying this migration.
