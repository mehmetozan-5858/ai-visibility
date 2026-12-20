BEGIN;
CREATE TABLE stores (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 200),
 slug text NOT NULL UNIQUE CHECK(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE store_members (
 store_id uuid NOT NULL REFERENCES stores(id),
 auth_subject text NOT NULL,
 role text NOT NULL CHECK(role IN ('owner','editor')),
 PRIMARY KEY(store_id,auth_subject)
);
CREATE TABLE storefront_products (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 client_id uuid NOT NULL REFERENCES stores(id),
 title_de text NOT NULL CHECK(length(trim(title_de)) BETWEEN 1 AND 200),
 title_en text NOT NULL CHECK(length(trim(title_en)) BETWEEN 1 AND 200),
 description_de text NOT NULL DEFAULT '',
 description_en text NOT NULL DEFAULT '',
 price_cents integer CHECK(price_cents >= 0),
 currency text NOT NULL DEFAULT 'EUR' CHECK(currency='EUR'),
 published boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(client_id,id)
);
CREATE TABLE storefront_variants (
 client_id uuid NOT NULL,
 product_id uuid NOT NULL,
 size text NOT NULL CHECK(length(trim(size)) BETWEEN 1 AND 40),
 stock integer NOT NULL DEFAULT 0 CHECK(stock>=0),
 PRIMARY KEY(client_id,product_id,size),
 FOREIGN KEY(client_id,product_id) REFERENCES storefront_products(client_id,id)
);
CREATE TABLE storefront_images (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 client_id uuid NOT NULL,
 product_id uuid NOT NULL,
 image_url text NOT NULL CHECK(image_url LIKE 'https://%'),
 alt_de text NOT NULL DEFAULT '',
 alt_en text NOT NULL DEFAULT '',
 position integer NOT NULL DEFAULT 0 CHECK(position>=0),
 approved boolean NOT NULL DEFAULT false,
 FOREIGN KEY(client_id,product_id) REFERENCES storefront_products(client_id,id)
);
CREATE INDEX storefront_products_client_idx ON storefront_products(client_id,published);
COMMIT;
-- Apply only to a fresh standalone customer database, never the builder database.
-- Auth subject must be verified by the customer's own authentication service.
-- Server authorization and restricted database roles are required before exposure.
